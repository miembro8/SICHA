-- SICHA · Las respuestas del sondeo de verano por alumno las ve solo el admin (Helfer, 26 dic)
-- Cada alumno sigue viendo las suyas. El docente ve totales por curso (v_summer_demand y
-- summer_interested_students) y sus avisos de cruce dicen cuántos alumnos comparten, no quiénes.

alter policy surveys_read on public.summer_surveys
  using (student_id = (select auth.uid()) or (select public.is_admin()));

alter policy selections_read on public.summer_selections
  using ((select public.is_admin()) or exists (
    select 1 from public.summer_surveys s
     where s.id = summer_selections.survey_id and s.student_id = (select auth.uid())));

alter policy selection_prereqs_read on public.summer_selection_prereqs
  using ((select public.is_admin()) or exists (
    select 1 from public.summer_selections sel
      join public.summer_surveys s on s.id = sel.survey_id
     where sel.id = summer_selection_prereqs.selection_id and s.student_id = (select auth.uid())));
