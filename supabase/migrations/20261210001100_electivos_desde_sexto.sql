-- =====================================================================
-- SICHA · 11 · Los electivos y electivos complementarios solo se muestran
-- (y se pueden elegir) desde el 6.º ciclo relativo.
-- =====================================================================
create or replace function public.my_eligible_courses(p_period_id uuid default null)
returns table (
  course_id uuid, course_code text, course_name text, credits int,
  cycle smallint, course_type public.plan_course_type, prerequisites jsonb)
language sql stable security definer set search_path = ''
as $$
  select v.course_id, v.course_code, v.course_name, v.credits, v.cycle, v.course_type, v.prerequisites
  from public.my_academic_context(p_period_id) ctx
  join public.v_plan_courses v on v.school_id = ctx.school_id
  where (v.course_type = 'obligatorio' and v.cycle <= ctx.relative_cycle)
     or (v.course_type <> 'obligatorio' and ctx.relative_cycle >= 6)
  order by v.cycle nulls last, v.course_code
$$;
