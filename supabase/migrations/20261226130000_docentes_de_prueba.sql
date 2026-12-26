-- SICHA · Docentes de prueba con un correo que no es de la UNI (Helfer, 26 dic)
-- Solo entran los correos marcados con es_prueba en accesos, que se agregan a mano, fuera del repositorio.
-- No corresponden a ningún docente real: el admin les presta cursos en «Vincular docentes con sus cursos».

alter table public.accesos  add column es_prueba boolean not null default false;
alter table public.profiles add column es_prueba boolean not null default false;
comment on column public.accesos.es_prueba is 'Docente de prueba: puede usar un correo que no es de la UNI y no corresponde a un docente real';

alter table public.accesos
  drop constraint accesos_email_check,
  drop constraint accesos_check;
alter table public.accesos
  add constraint accesos_email_check check (
    email = lower(trim(email))
    and (role = 'admin' or es_prueba or email like '%@uni.pe' or email like '%@uni.edu.pe')),
  add constraint accesos_check check (
       (role = 'student' and code is not null and docente is null and not es_prueba)
    or (role = 'teacher' and code is null and (docente is null) = es_prueba)
    or (role = 'admin'   and code is null and docente is null and not es_prueba));

alter table public.profiles drop constraint profiles_email_check;
alter table public.profiles add constraint profiles_email_check
  check (role = 'admin' or es_prueba or lower(email) like '%@uni.pe' or lower(email) like '%@uni.edu.pe');

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v public.accesos;
begin
  -- Solo Google demuestra que el correo es suyo. Esto también cierra el registro con contraseña.
  if coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google' then
    raise exception 'Las cuentas nuevas entran con Google';
  end if;

  select * into v from public.accesos where email = lower(new.email);
  if not found then
    raise exception 'El correo % no está en las listas de SICHA', new.email;
  end if;

  insert into public.profiles (id, email, full_name, code, role, es_prueba)
  values (new.id, lower(new.email), v.full_name, v.code, v.role, v.es_prueba);

  if v.role = 'teacher' and not v.es_prueba then
    -- El docente real recupera sus cursos aunque estén prestados a una cuenta de prueba
    update public.docentes d set profile_id = new.id
     where d.full_name = v.docente
       and (d.profile_id is null
            or exists (select 1 from public.profiles p where p.id = d.profile_id and p.es_prueba));
    if found then
      update public.sections      set teacher_id = new.id where teacher_name = v.docente;
      update public.section_slots set teacher_id = new.id where teacher_name = v.docente;
    end if;
  end if;
  return new;
end $$;
