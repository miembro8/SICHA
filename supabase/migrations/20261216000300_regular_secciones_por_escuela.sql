-- =====================================================================
-- SICHA · Ciclo regular: el alumno ve solo lo de su escuela (Helfer, 16 dic)
--   * Solo cursos del plan vigente de su escuela (EPIES → Estadística,
--     EPIEC → Economía).
--   * Electivo y electivo complementario solo desde el 6.º ciclo relativo
--     (misma regla que verano).
--   * Cursos compartidos por ambas escuelas: Estadística ve las secciones
--     A–J y Economía las K–Z. Si el curso es de una sola escuela, se ven
--     todas sus secciones.
-- =====================================================================
create or replace function public.my_regular_sections(p_period_id uuid)
returns setof public.v_published_sections
language sql stable security invoker set search_path = ''
as $$
  with ctx as (select * from public.my_academic_context(p_period_id))
  select v.*
  from public.v_published_sections v
  cross join ctx
  join public.v_plan_courses pc on pc.school_id = ctx.school_id and pc.course_id = v.course_id
  where v.period_id = p_period_id
    and (pc.course_type = 'obligatorio' or ctx.relative_cycle >= 6)
    and (
      (select count(distinct sp.school_id) from public.plan_courses x
         join public.study_plans sp on sp.id = x.plan_id and sp.is_current
        where x.course_id = v.course_id) < 2
      or (ctx.school_code = 'EPIES' and upper(v.section_code) <  'K')
      or (ctx.school_code = 'EPIEC' and upper(v.section_code) >= 'K')
    )
  order by v.course_code, v.section_code
$$;
grant execute on function public.my_regular_sections(uuid) to authenticated;
