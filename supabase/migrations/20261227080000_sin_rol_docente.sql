-- Solo quedan tres roles: estudiante, secretaría y administrador. Los docentes no entran a SICHA.
-- Sus nombres se conservan en docentes, sections y section_slots, porque salen en los horarios.

-- Copia privada de lo que se borra o se suelta; la web no puede leer este esquema
create schema respaldo_docentes;
revoke all on schema respaldo_docentes from public, anon, authenticated;
create table respaldo_docentes.profiles as select * from public.profiles where role = 'teacher';
create table respaldo_docentes.accesos  as select * from public.accesos where role = 'teacher';
create table respaldo_docentes.sections as
  select id, teacher_id, teacher_name from public.sections where teacher_id in (select id from respaldo_docentes.profiles);

update public.sections           set teacher_id = null where teacher_id in (select id from public.profiles where role = 'teacher');
update public.section_slots      set teacher_id = null where teacher_id in (select id from public.profiles where role = 'teacher');
update public.schedule_proposals set teacher_id = null where teacher_id in (select id from public.profiles where role = 'teacher');

-- El perfil se borra en cascada
delete from auth.users where id in (select id from public.profiles where role = 'teacher');
delete from public.accesos where role = 'teacher';

-- 'teacher' sigue en el tipo user_role, porque Postgres no deja quitar un valor, pero nadie puede tenerlo
alter table public.profiles drop constraint profiles_sin_cadena_aprobacion;
alter table public.profiles add constraint profiles_tres_roles check (role in ('student', 'secretary', 'admin'));

alter table public.accesos drop constraint accesos_role_check, drop constraint accesos_check;
alter table public.accesos
  add constraint accesos_role_check check (role in ('student', 'secretary', 'admin')),
  add constraint accesos_check check (
    docente is null
    and ((role = 'student' and code is not null and not es_prueba)
      or (role = 'secretary' and code is null)
      or (role = 'admin' and code is null and not es_prueba)));

create or replace function public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  return new;
end $function$;
