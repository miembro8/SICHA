-- La secretaría de prueba puede entrar con un correo que no es de la UNI, igual que antes los docentes de prueba.
-- Se marca con es_prueba en accesos, a mano y fuera del repositorio.
alter table public.accesos drop constraint accesos_check;
alter table public.accesos add constraint accesos_check check (
  (role = 'student' and code is not null and docente is null and not es_prueba)
  or (role = 'teacher' and code is null and (docente is null) = es_prueba)
  or (role = 'secretary' and code is null and docente is null)
  or (role = 'admin' and code is null and docente is null and not es_prueba));
comment on column public.accesos.es_prueba is 'Cuenta de prueba (docente o secretaría): puede usar un correo que no es de la UNI.';
