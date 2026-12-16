-- =====================================================================
-- SICHA · FEP91 Evaluación Social de Proyectos (Helfer, 16 dic):
-- curso obligatorio de Economía (EPIEC), 9.º ciclo, prerrequisito FEP81.
-- Ya era prerrequisito de EEP01, EEP02 y FEP01 pero no estaba en ningún plan.
-- =====================================================================
insert into public.plan_courses (plan_id, course_id, cycle, course_type)
select sp.id, c.id, 9, 'obligatorio'
from public.study_plans sp
join public.schools s on s.id = sp.school_id and s.code = 'EPIEC'
cross join public.courses c
where sp.is_current and c.code = 'FEP91'
on conflict do nothing;

insert into public.plan_prerequisites (plan_id, course_id, prerequisite_id)
select sp.id, c.id, p.id
from public.study_plans sp
join public.schools s on s.id = sp.school_id and s.code = 'EPIEC'
cross join public.courses c
cross join public.courses p
where sp.is_current and c.code = 'FEP91' and p.code = 'FEP81'
on conflict do nothing;
