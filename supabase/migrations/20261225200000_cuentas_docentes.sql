-- SICHA · Cuentas de docentes creadas desde el directorio (Helfer, 25 dic)
-- 1. Los docentes usan @uni.edu.pe y los alumnos @uni.pe: se aceptan los dos dominios.
-- 2. scripts/cuentas deja la cuenta con rol docente y vinculada a su nombre en docentes.

alter table public.profiles drop constraint profiles_email_check;
alter table public.profiles add constraint profiles_email_check
  check (lower(email) like '%@uni.pe' or lower(email) like '%@uni.edu.pe');

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_school uuid;
begin
  if lower(coalesce(new.email, '')) not like '%@uni.pe'
     and lower(coalesce(new.email, '')) not like '%@uni.edu.pe' then
    raise exception 'Solo se permiten correos institucionales @uni.pe o @uni.edu.pe';
  end if;

  select id into v_school
  from public.schools
  where code = upper(nullif(trim(new.raw_user_meta_data ->> 'school_code'), ''));

  -- El rol NUNCA se toma de los metadatos: siempre 'student'.
  insert into public.profiles (id, email, full_name, code, school_id, role)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(upper(trim(new.raw_user_meta_data ->> 'code')), ''),
    v_school,
    'student'
  );
  return new;
end $$;

-- Solo la usa el script, con la clave secreta. No reemplaza una cuenta ya vinculada (p. ej. las de prueba).
create or replace function public.activate_docente_account(p_docente text, p_profile_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_linked uuid;
begin
  select profile_id into v_linked from public.docentes where full_name = p_docente for update;
  if not found then raise exception 'No existe el docente %', p_docente; end if;
  if v_linked is not null and v_linked <> p_profile_id then
    raise exception 'El docente % ya tiene otra cuenta vinculada', p_docente;
  end if;

  update public.profiles set role = 'teacher' where id = p_profile_id;
  if not found then raise exception 'Cuenta no encontrada'; end if;
  update public.docentes      set profile_id = p_profile_id where full_name = p_docente;
  update public.sections      set teacher_id = p_profile_id where teacher_name = p_docente;
  update public.section_slots set teacher_id = p_profile_id where teacher_name = p_docente;
end $$;
revoke execute on function public.activate_docente_account(text, uuid) from public, anon, authenticated;
grant execute on function public.activate_docente_account(text, uuid) to service_role;
