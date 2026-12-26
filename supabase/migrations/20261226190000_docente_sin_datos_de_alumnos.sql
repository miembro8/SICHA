-- SICHA · El docente no ve datos de alumnos; el admin ve también los horarios guardados (Helfer, 26 dic)
-- Créditos y perfiles: cada uno los suyos y el admin todos. El docente trabaja con totales por curso
-- y con los pedidos agrupados de sus secciones, que no llevan nombres.

alter policy student_records_read on public.student_records
  using (student_code = (select public.my_code()) or (select public.is_admin()));

alter policy profiles_read on public.profiles
  using (id = (select auth.uid()) or (select public.is_admin()));

-- Guardar un horario es del estudiante; el admin puede verlos todos
alter policy saved_schedules_own on public.saved_schedules
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()) and (select public.my_role()) = 'student');

create policy saved_schedules_admin_read on public.saved_schedules
  for select to authenticated using ((select public.is_admin()));

create policy saved_sections_admin_read on public.saved_schedule_sections
  for select to authenticated using ((select public.is_admin()));
