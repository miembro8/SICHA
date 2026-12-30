-- =====================================================================
-- SICHA · Tres prerrequisitos mal cargados en el plan de Económica
-- (avance curricular oficial, plan 2018-II; Helfer, 29 dic)
-- =====================================================================
--   FEE61 Macroeconomía Dinámica: FCB53 y FEE42 (pedía FCB53 y FEE51)
--   BRN01 Realidad Nacional: ninguno (pedía FCB53 y FEE42)
--   FEF31 Matemática Financiera: FSE22 (no pedía nada; en Estadística sigue sin pedir)
-- También venían así en la base anterior. En una base nueva las tablas están vacías y
-- esto no hace nada: 01_catalogo.sql ya trae los datos corregidos.

do $$
declare
  v_plan uuid := (select sp.id from public.study_plans sp join public.schools s on s.id = sp.school_id
                   where s.code = 'EPIEC' and sp.is_current);
begin
  delete from public.plan_prerequisites pp
   using public.courses c, public.courses p
   where pp.plan_id = v_plan and c.id = pp.course_id and p.id = pp.prerequisite_id
     and (c.code, p.code) in (('FEE61', 'FEE51'), ('BRN01', 'FCB53'), ('BRN01', 'FEE42'));

  insert into public.plan_prerequisites (plan_id, course_id, prerequisite_id)
  select pc.plan_id, c.id, p.id
    from (values ('FEE61', 'FEE42'), ('FEF31', 'FSE22')) x(curso, pre)
    join public.courses c on c.code = x.curso and c.base_course_id is null
    join public.courses p on p.code = x.pre and p.base_course_id is null
    join public.plan_courses pc on pc.plan_id = v_plan and pc.course_id = c.id
  on conflict do nothing;

  -- Quien ya guardó uno de estos cursos conserva su curso. Sus casillas salen de lo que guardó, no del
  -- plan: sin esto no vería el prerrequisito nuevo y no podría volver a guardar su sondeo.
  -- El nuevo queda sin marcar: solo el alumno puede declarar que lo aprobó.
  delete from public.summer_selection_prereqs q
   using public.summer_selections se, public.summer_surveys sv, public.profiles pr, public.schools s,
         public.academic_periods ap, public.courses c
   where se.id = q.selection_id and sv.id = se.survey_id and pr.id = sv.student_id and s.id = pr.school_id
     and s.code = 'EPIEC' and ap.id = sv.period_id and ap.state::text <> 'cerrado'
     and c.id = se.course_id and c.code in ('FEE61', 'BRN01', 'FEF31')
     and not exists (select 1 from public.plan_prerequisites pp
                      where pp.plan_id = v_plan and pp.course_id = c.id and pp.prerequisite_id = q.prerequisite_id);

  insert into public.summer_selection_prereqs (selection_id, prerequisite_id, declared_approved)
  select se.id, pp.prerequisite_id, false
    from public.summer_selections se
    join public.summer_surveys sv on sv.id = se.survey_id
    join public.profiles pr on pr.id = sv.student_id
    join public.schools s on s.id = pr.school_id and s.code = 'EPIEC'
    join public.academic_periods ap on ap.id = sv.period_id and ap.state::text <> 'cerrado'
    join public.courses c on c.id = se.course_id and c.code in ('FEE61', 'FEF31')
    join public.plan_prerequisites pp on pp.plan_id = v_plan and pp.course_id = c.id
  on conflict do nothing;
end $$;
