-- Verano: los cruces se revisan escuela por escuela (Helfer, 27 dic).
-- Un curso compartido puede ser de ciclos distintos en Economía y en Estadística. Si dos cursos que llevan
-- las dos escuelas chocan solo en una, es un aviso y la secretaría decide. Se sigue bloqueando cuando chocan
-- en todas las escuelas que llevan ambos cursos (por ejemplo, con un curso propio de una sola escuela).
-- El ciclo regular no cambia.

-- Sin filas: no chocan en ninguna escuela. `blocks`: chocan en todas las escuelas que llevan los dos cursos.
-- `detail`: una línea por escuela.
create function public.summer_cycle_clash(p_a uuid, p_b uuid)
returns table (blocks boolean, detail text)
language sql stable security definer set search_path = ''
as $$
  with plan as (
    select v.school_id, v.course_id, v.cycle, v.course_type = 'obligatorio' as required
    from public.v_plan_courses v where v.course_id in (p_a, p_b)
  ),
  by_school as (
    select s.code,
      case s.code when 'EPIEC' then 'Economía' when 'EPIES' then 'Estadística' else s.name end as label,
      (select min(x.cycle) from plan x where x.school_id = s.id and x.course_id = p_a) as cycle_a,
      (select min(x.cycle) from plan x where x.school_id = s.id and x.course_id = p_b) as cycle_b,
      (select min(x.cycle) from plan x join plan y on y.school_id = x.school_id and y.cycle = x.cycle
        where x.school_id = s.id and x.course_id = p_a and y.course_id = p_b
          and x.required and y.required) as clash_cycle
    from public.schools s
    where s.id in (select school_id from plan)
  )
  select bool_and(b.clash_cycle is not null) filter (where b.cycle_a is not null and b.cycle_b is not null),
    string_agg(case
      when b.clash_cycle is not null then format('%s: choca. Los dos son del ciclo %s.', b.label, b.clash_cycle)
      when b.cycle_a is null or b.cycle_b is null then format('%s: sin problema. %s no es de esta escuela.', b.label,
        (select public.pretty_course_name(c.name) from public.courses c
          where c.id = case when b.cycle_a is null then p_a else p_b end))
      when b.cycle_a <> b.cycle_b then format('%s: sin problema. Son de ciclos distintos (%s y %s).', b.label, b.cycle_a, b.cycle_b)
      else format('%s: sin problema. Uno de los dos es electivo.', b.label) end,
      E'\n' order by b.clash_cycle is null, b.code)
  from by_school b
  having bool_or(b.clash_cycle is not null)
$$;
revoke all on function public.summer_cycle_clash(uuid, uuid) from public, anon, authenticated;

create or replace function public.summer_check_internal(p_proposal_id uuid)
 RETURNS TABLE(severity text, my_course text, other_course text, other_teacher text, day_of_week smallint, start_time time without time zone, end_time time without time zone, students integer, message text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    join public.summer_other_slots(p.period_id, p.teacher_name) o
      on o.day_of_week = m.day_of_week and o.course_id <> m.course_id
     and public.timerange(m.start_time, m.end_time) && public.timerange(o.start_time, o.end_time)
  ),
  scored as (
    select x.*, k.blocks, k.detail,
      (select count(distinct sa.survey_id)::int
         from public.summer_selections sa
         join public.summer_selections sb on sb.survey_id = sa.survey_id
         join public.summer_surveys sv on sv.id = sa.survey_id
        where sv.period_id = (select period_id from p)
          and sa.course_id = x.a and sb.course_id = x.b
          and sa.withdrawn_at is null and sb.withdrawn_at is null) as shared
    from pairs x
    left join lateral public.summer_cycle_clash(x.a, x.b) k on true
  )
  select distinct
    case when blocks is not true then 'aviso' when committed then 'regla' else 'regla_borrador' end,
    ca.code, cb.code, teacher_name, day_of_week, st, en, shared,
    case
      when detail is not null then
        format('%s y %s van a la misma hora.%s%s',
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name),
               case when blocks and not committed
                 then format(' El horario de %s todavía no se comparte.', coalesce(teacher_name, 'otro docente')) else '' end,
               E'\n' || detail)
        || case when not blocks and shared > 0
             then format(E'\n%s alumno(s) eligieron los dos cursos.', shared) else '' end
      else
        format('%s alumno(s) eligieron %s y %s, y sus horarios se cruzan.', shared,
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name))
    end
  from scored
  join public.courses ca on ca.id = scored.a
  join public.courses cb on cb.id = scored.b
  where detail is not null or shared > 0
  union all
  select severity, my_course, other_course, null, day_of_week, start_time, end_time, 0, message
  from public.summer_room_clashes(p_proposal_id)
  union all
  select 'regla', ca.code, cb.code, null, a.day_of_week,
         greatest(a.start_time, b.start_time), least(a.end_time, b.end_time), 0,
         case when a.course_id = b.course_id
           then format('Hay dos clases de %s a la misma hora. Un docente no puede estar en dos lugares a la vez.',
                       public.pretty_course_name(ca.name))
           else format('%s y %s están a la misma hora. Un docente no puede estar en dos lugares a la vez.',
                       public.pretty_course_name(ca.name), public.pretty_course_name(cb.name)) end
  from mine a
  join mine b on b.id > a.id and b.day_of_week = a.day_of_week
   and public.timerange(a.start_time, a.end_time) && public.timerange(b.start_time, b.end_time)
  join public.courses ca on ca.id = a.course_id
  join public.courses cb on cb.id = b.course_id
$function$;

create or replace function public.summer_check_slot(p_proposal_id uuid, p_section_id uuid, p_day smallint, p_start time without time zone, p_end time without time zone, p_classroom_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(severity text, message text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with p as (
    select x.* from public.schedule_proposals x
    where x.id = p_proposal_id and public.can_see_proposal(x)
  ),
  mine as (
    select s.course_id, c.name from public.sections s
    join p on p.period_id = s.period_id and p.teacher_name = s.teacher_name
    join public.courses c on c.id = s.course_id
    where s.id = p_section_id and p_start < p_end
  ),
  others as (
    select o.*, c.name as course_name, k.blocks, k.detail,
      (select count(distinct sa.survey_id)::int
         from public.summer_selections sa
         join public.summer_selections sb on sb.survey_id = sa.survey_id
         join public.summer_surveys sv on sv.id = sa.survey_id
        where sv.period_id = p.period_id
          and sa.course_id = m.course_id and sb.course_id = o.course_id
          and sa.withdrawn_at is null and sb.withdrawn_at is null) as shared
    from p cross join mine m
    join public.summer_other_slots(p.period_id, p.teacher_name) o
      on o.day_of_week = p_day and o.course_id <> m.course_id
     and public.timerange(o.start_time, o.end_time) && public.timerange(p_start, p_end)
    join public.courses c on c.id = o.course_id
    left join lateral public.summer_cycle_clash(m.course_id, o.course_id) k on true
  ),
  latest as (
    select distinct on (o.teacher_name) o.*
    from public.schedule_proposals o join p on o.period_id = p.period_id
    where o.status <> 'rechazada' and o.teacher_name <> p.teacher_name
    order by o.teacher_name, o.version desc
  ),
  found as (
    -- mismo ciclo, o alumnos en común
    select case when blocks is not true then 'aviso' when committed then 'regla' else 'regla_borrador' end as severity,
      format('%s (docente %s) va de %s a %s. ', public.pretty_course_name(course_name),
             coalesce(teacher_name, 'por asignar'), to_char(start_time, 'HH24:MI'), to_char(end_time, 'HH24:MI'))
      || case
        when blocks and committed then E'Ya está compartido, así que no pueden cruzarse.\n' || detail
        when blocks then E'Todavía no se comparte: el primero que comparta conserva la hora.\n' || detail
        when detail is not null then E'Choca solo en una escuela: puedes agregarlo.\n' || detail
          || case when shared > 0 then format(E'\n%s alumno(s) eligieron los dos cursos.', shared) else '' end
        when shared = 1 then '1 alumno eligió los dos cursos.'
        else format('%s alumnos eligieron los dos cursos.', shared) end as message
    from others where detail is not null or shared > 0
    union
    -- misma aula
    select case when l.status <> 'borrador' or l.shared_at is not null then 'regla' else 'regla_borrador' end,
      format('El aula %s la usa %s (docente %s) de %s a %s. ', cr.name, public.pretty_course_name(c.name),
             coalesce(s.teacher_name, 'por asignar'), to_char(o.start_time, 'HH24:MI'), to_char(o.end_time, 'HH24:MI'))
      || case when l.status <> 'borrador' or l.shared_at is not null
        then 'Ese horario ya está compartido. Elige otra aula u otra hora.'
        else 'Todavía no se comparte: el primero que comparta conserva el aula.' end
    from mine
    cross join latest l
    join public.proposal_slots o on o.proposal_id = l.id and o.day_of_week = p_day and o.classroom_id = p_classroom_id
     and public.timerange(o.start_time, o.end_time) && public.timerange(p_start, p_end)
    join public.sections s on s.id = o.section_id and s.is_open
    join public.courses c on c.id = s.course_id
    join public.classrooms cr on cr.id = o.classroom_id
  )
  select severity, message from found
  order by case severity when 'regla' then 0 when 'regla_borrador' then 1 else 2 end, message
$function$;

-- Reemplazada por summer_cycle_clash
drop function public.summer_same_cycle(uuid, uuid);
