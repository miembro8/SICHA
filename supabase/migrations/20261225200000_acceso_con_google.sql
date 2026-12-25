-- SICHA · Entrar con Google en lugar de registrarse (Helfer, 25 dic)
-- accesos dice quién es cada correo UNI: un alumno (con su código) o un docente (con su nombre en docentes).
-- Se llena desde las listas de la facultad, fuera del repositorio porque son datos personales.

create table public.accesos (
  email      text primary key
             check (email = lower(trim(email)) and (email like '%@uni.pe' or email like '%@uni.edu.pe')),
  role       public.user_role not null check (role in ('student', 'teacher')),
  full_name  text not null check (trim(full_name) <> ''),
  code       text unique,                                                                  -- alumno
  docente    text unique references public.docentes (full_name) on update cascade,         -- docente
  created_at timestamptz not null default now(),
  check ((role = 'student' and code is not null and docente is null)
      or (role = 'teacher' and docente is not null and code is null))
);
comment on table public.accesos is 'Correos UNI que pueden entrar con Google y a quién corresponde cada uno';

alter table public.accesos enable row level security;
revoke all on public.accesos from anon, authenticated;
grant select, insert, update, delete on public.accesos to authenticated;
create policy accesos_admin on public.accesos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.profiles drop constraint profiles_email_check;
alter table public.profiles add constraint profiles_email_check
  check (lower(email) like '%@uni.pe' or lower(email) like '%@uni.edu.pe');

-- La primera vez que alguien entra, su perfil sale de accesos; la persona no declara nada.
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

  insert into public.profiles (id, email, full_name, code, role)
  values (new.id, lower(new.email), v.full_name, v.code, v.role);

  if v.role = 'teacher' then
    -- Si el docente ya tiene una cuenta vinculada (p. ej. de prueba), no se toca
    update public.docentes set profile_id = new.id where full_name = v.docente and profile_id is null;
    if found then
      update public.sections      set teacher_id = new.id where teacher_name = v.docente;
      update public.section_slots set teacher_id = new.id where teacher_name = v.docente;
    end if;
  end if;
  return new;
end $$;

-- Google une por correo: nadie puede ponerse el correo de otro en una cuenta ya creada
create or replace function public.block_email_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'El correo de una cuenta no se puede cambiar';
end $$;
revoke execute on function public.block_email_change() from public, anon, authenticated;
create trigger on_auth_email_change
  before update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.block_email_change();
