-- =====================================================================
-- SICHA · Regla de dispersión de 3 ciclos consecutivos (Helfer, 16 dic)
--   SICHA no sabe qué cursos aprobó el alumno, así que se asume el caso
--   optimista: aprobó todo lo anterior a su ciclo relativo N (el ciclo en
--   el que está por sus créditos). Su ciclo más atrasado pendiente es N
--   y puede llevar cursos obligatorios de los ciclos N, N+1 y N+2.
--   Los electivos no tienen ciclo: siguen la regla de «desde 6.º ciclo».
-- =====================================================================
create or replace function public.my_regular_sections(p_period_id uuid)
returns setof public.v_published_sections
language sql stable set search_path = ''
as $$
  with ctx as (select * from public.my_academic_context(p_period_id))
  select v.*
  from public.v_published_sections v
  cross join ctx
  join public.v_plan_courses pc on pc.school_id = ctx.school_id and pc.course_id = v.course_id
  where v.period_id = p_period_id
    and v.school_id = ctx.school_id
    and (pc.course_type = 'obligatorio' or ctx.relative_cycle >= 6)
    and (pc.cycle is null or pc.cycle between ctx.relative_cycle and ctx.relative_cycle + 2)
  order by v.course_code, v.section_code
$$;
