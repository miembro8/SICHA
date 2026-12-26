-- SICHA · La cuenta de administrador puede usar un correo que no es de la UNI (Helfer, 26 dic)
-- Alumnos y docentes siguen entrando solo con @uni.pe o @uni.edu.pe.
-- El correo del administrador se agrega a accesos a mano, fuera del repositorio.

alter table public.accesos
  drop constraint accesos_email_check,
  drop constraint accesos_role_check,
  drop constraint accesos_check;

alter table public.accesos
  add constraint accesos_email_check check (
    email = lower(trim(email))
    and (role = 'admin' or email like '%@uni.pe' or email like '%@uni.edu.pe')),
  add constraint accesos_role_check check (role in ('student', 'teacher', 'admin')),
  add constraint accesos_check check (
       (role = 'student' and code is not null and docente is null)
    or (role = 'teacher' and docente is not null and code is null)
    or (role = 'admin'   and code is null and docente is null));

comment on table public.accesos is 'Correos que pueden entrar con Google y a quién corresponde cada uno';

alter table public.profiles drop constraint profiles_email_check;
alter table public.profiles add constraint profiles_email_check
  check (role = 'admin' or lower(email) like '%@uni.pe' or lower(email) like '%@uni.edu.pe');
