-- =====================================================================
-- SICHA · Dispersión por ciclos completos (Helfer, 16 dic)
--   k = último ciclo cuyos créditos obligatorios acumulados (1..k) alcanzan
--   los créditos del alumno (caso optimista: aprobó todo hasta k).
--   Ventana de dispersión: k+1, k+2, k+3.
--   Además se muestran los ciclos 1..k («ciclos anteriores», por si debe
--   algún curso), porque SICHA no sabe qué cursos aprobó. Nunca pasa de k+3.
-- =====================================================================
create or replace function public.my_dispersion(p_period_id uuid default null)
returns table (completed_cycle int, window_from int, window_to int)
language sql stable security definer set search_path = ''
as $$
  with ctx as (select * from public.my_academic_context(p_period_id)),
  k as (
    select coalesce(max(g.cycle), 0) as k
    from ctx
    join public.study_plans sp on sp.school_id = ctx.school_id and sp.is_current
    cross join generate_series(1, 10) g(cycle)
    where (select coalesce(sum(c.credits), 0) from public.plan_courses pc
             join public.courses c on c.id = pc.course_id
            where pc.plan_id = sp.id and pc.course_type = 'obligatorio' and pc.cycle <= g.cycle)
          <= ctx.total_credits
  )
  select k, k + 1, k + 3 from k
$$;
grant execute on function public.my_dispersion(uuid) to authenticated;

create or replace function public.my_regular_sections(p_period_id uuid)
returns setof public.v_published_sections
language sql stable set search_path = ''
as $$
  with ctx as (select * from public.my_academic_context(p_period_id)),
       d   as (select * from public.my_dispersion(p_period_id))
  select v.*
  from public.v_published_sections v
  cross join ctx
  cross join d
  join public.v_plan_courses pc on pc.school_id = ctx.school_id and pc.course_id = v.course_id
  where v.period_id = p_period_id
    and v.school_id = ctx.school_id
    and (pc.course_type = 'obligatorio' or ctx.relative_cycle >= 6)
    and (pc.cycle is null or pc.cycle <= d.window_to)
  order by v.course_code, v.section_code
$$;
