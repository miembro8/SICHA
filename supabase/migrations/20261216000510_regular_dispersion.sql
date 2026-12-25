-- =====================================================================
-- SICHA · Regla de dispersión de 3 ciclos consecutivos (Helfer, 16 dic)
--   SICHA no sabe qué cursos aprobó el alumno, así que se asume el caso
--   optimista. El ciclo relativo N sale de los créditos y su rango termina
--   en los créditos obligatorios de los ciclos 1..N: N es el último ciclo
--   que ya completó. Su ciclo más atrasado pendiente es N+1 y puede llevar
--   cursos obligatorios de los ciclos N+1, N+2 y N+3.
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
    and (pc.cycle is null or pc.cycle between ctx.relative_cycle + 1 and ctx.relative_cycle + 3)
  order by v.course_code, v.section_code
$$;
