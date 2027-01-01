-- Mapa general de horarios de la secretaría (Helfer, 1 ene): qué cursos abiertos del verano no pueden cruzarse por ser del mismo
-- ciclo, y cuántos alumnos llevan los dos. Son las reglas de summer_check_slot, para todos los cursos de una vez.
create function public.summer_course_pairs(p_period_id uuid)
returns table (course_a uuid, course_b uuid, cycle smallint, students integer)
language sql stable security definer set search_path = ''
as $$
  with open as (
    select distinct s.course_id from public.sections s
    where s.period_id = p_period_id and s.is_open and public.can_schedule()
  ),
  shared as (
    select a.course_id as a, b.course_id as b, count(distinct a.survey_id)::int as n
    from public.summer_surveys sv
    join public.summer_selections a on a.survey_id = sv.id and a.withdrawn_at is null
    join public.summer_selections b on b.survey_id = sv.id and b.withdrawn_at is null and b.course_id <> a.course_id
    where sv.period_id = p_period_id and public.can_schedule()
    group by 1, 2
  )
  select x.a, x.b, x.cyc, x.n
  from (select a.course_id as a, b.course_id as b, public.summer_same_cycle(a.course_id, b.course_id) as cyc, coalesce(s.n, 0) as n
        from open a join open b on b.course_id <> a.course_id
        left join shared s on s.a = a.course_id and s.b = b.course_id) x
  where x.cyc is not null or x.n > 0
$$;
revoke execute on function public.summer_course_pairs(uuid) from public, anon;
grant execute on function public.summer_course_pairs(uuid) to authenticated;
