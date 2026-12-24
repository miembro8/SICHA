-- SICHA · Verano: el cruce entre cursos del mismo ciclo se muestra siempre como regla (Helfer, 23 dic)
--   'regla'          el otro docente ya compartió (o ambos cursos son míos): impide compartir y enviar
--   'regla_borrador' el otro docente aún no comparte: quien comparte primero conserva la hora
--   'aviso'          alumnos en común entre cursos de distinto ciclo: solo informa
-- Los mensajes usan el nombre del curso, no el código.

create or replace function public.summer_check_internal(p_proposal_id uuid)
returns table (severity text, my_course text, other_course text, other_teacher text,
               day_of_week smallint, start_time time, end_time time, students int, message text)
language sql stable security definer set search_path = ''
as $$
  with p as (
    select * from public.schedule_proposals where id = p_proposal_id
  ),
  mine as (
    select ps.id, ps.day_of_week, ps.start_time, ps.end_time, s.course_id
    from p join public.proposal_slots ps on ps.proposal_id = p.id
    join public.sections s on s.id = ps.section_id and s.is_open
  ),
  pairs as (
    -- con otros docentes
    select m.course_id as a, o.course_id as b, o.teacher_name, o.committed,
           m.day_of_week, greatest(m.start_time, o.start_time) as st, least(m.end_time, o.end_time) as en
    from mine m
    cross join p
    join public.summer_other_slots(p.period_id, p.teacher_id) o
      on o.day_of_week = m.day_of_week and o.course_id <> m.course_id
     and public.timerange(m.start_time, m.end_time) && public.timerange(o.start_time, o.end_time)
    union all
    -- dentro de mi propia propuesta (dos cursos míos)
    select a.course_id, b.course_id, null, true, a.day_of_week,
           greatest(a.start_time, b.start_time), least(a.end_time, b.end_time)
    from mine a join mine b on b.id > a.id and b.day_of_week = a.day_of_week
     and b.course_id <> a.course_id
     and public.timerange(a.start_time, a.end_time) && public.timerange(b.start_time, b.end_time)
  ),
  scored as (
    select x.*, public.summer_same_cycle(x.a, x.b) as cyc,
      (select count(distinct sa.survey_id)::int
         from public.summer_selections sa
         join public.summer_selections sb on sb.survey_id = sa.survey_id
         join public.summer_surveys sv on sv.id = sa.survey_id
        where sv.period_id = (select period_id from p)
          and sa.course_id = x.a and sb.course_id = x.b
          and sa.withdrawn_at is null and sb.withdrawn_at is null) as shared
    from pairs x
  )
  select distinct
    case when cyc is null then 'aviso' when committed then 'regla' else 'regla_borrador' end,
    ca.code, cb.code, teacher_name, day_of_week, st, en, shared,
    case
      when cyc is not null and committed then
        format('%s y %s son del ciclo %s: no pueden cruzarse.',
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name), cyc)
      when cyc is not null then
        format('%s y %s son del ciclo %s: no pueden cruzarse. %s todavía no comparte su horario.',
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name), cyc,
               coalesce(teacher_name, 'El otro docente'))
      else
        format('%s alumno(s) eligieron %s y %s, y sus horarios se cruzan.', shared,
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name))
    end
  from scored
  join public.courses ca on ca.id = scored.a
  join public.courses cb on cb.id = scored.b
  where cyc is not null or shared > 0
$$;
