-- SICHA · Alumnos distintos interesados en verano (Helfer, 23 dic)
-- El panel sumaba elecciones (un alumno puede elegir 2 cursos) y las llamaba «alumnos».
-- Solo devuelve un número; con p_school_id cuenta quienes eligieron algún curso del plan de esa escuela.

create or replace function public.summer_interested_students(p_period_id uuid, p_school_id uuid default null)
returns integer language sql stable security definer set search_path = '' as $$
  select count(distinct sv.student_id)::int
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
  where sv.period_id = p_period_id
    and (p_school_id is null
         or exists (select 1 from public.v_plan_courses v
                    where v.school_id = p_school_id and v.course_id = se.course_id))
$$;

revoke execute on function public.summer_interested_students(uuid, uuid) from public, anon;
grant execute on function public.summer_interested_students(uuid, uuid) to authenticated;
