-- Verano: un docente no puede estar en dos lugares a la misma hora (antes solo era un aviso),
-- y revisión de un bloque ANTES de agregarlo a «Vista semanal». El ciclo regular no cambia.

-- 1. Dos bloques propios a la misma hora: regla, también entre dos grupos del mismo curso.
--    share_summer_proposal y summer_guard_submit ya rechazan toda severidad 'regla'.
do $do$
declare def text; nuevo text; ini int; fin int;
begin
  def := pg_get_functiondef('public.summer_check_internal(uuid)'::regprocedure);
  ini := strpos(def, '    union all' || chr(10) || '    -- dentro de mi propia propuesta');
  fin := strpos(def, '  ),' || chr(10) || '  scored as (');
  if ini = 0 or fin < ini then raise exception 'summer_check_internal cambió: revisar la migración'; end if;
  nuevo := left(def, ini - 1) || substr(def, fin);
  def := nuevo;
  nuevo := replace(def,
    '  from public.summer_room_clashes(p_proposal_id)',
    $r$  from public.summer_room_clashes(p_proposal_id)
  union all
  select 'regla', ca.code, cb.code, null, a.day_of_week,
         greatest(a.start_time, b.start_time), least(a.end_time, b.end_time), 0,
         case when a.course_id = b.course_id
           then format('tienes dos clases de %s a la misma hora. Un docente no puede estar en dos lugares a la vez.',
                       public.pretty_course_name(ca.name))
           else format('tienes %s y %s a la misma hora. Un docente no puede estar en dos lugares a la vez.',
                       public.pretty_course_name(ca.name), public.pretty_course_name(cb.name)) end
  from mine a
  join mine b on b.id > a.id and b.day_of_week = a.day_of_week
   and public.timerange(a.start_time, a.end_time) && public.timerange(b.start_time, b.end_time)
  join public.courses ca on ca.id = a.course_id
  join public.courses cb on cb.id = b.course_id$r$);
  if nuevo = def then raise exception 'summer_check_internal cambió: revisar la migración'; end if;
  execute nuevo;
end $do$;

-- 2. Revisa un bloque que todavía no está en la propuesta, contra los horarios de los otros docentes.
--    El cruce con los bloques propios lo ve la web, que conoce también los que aún no se guardan.
create function public.summer_check_slot(
  p_proposal_id uuid, p_section_id uuid, p_day smallint, p_start time, p_end time, p_classroom_id uuid default null)
returns table(severity text, message text)
language sql stable security definer set search_path to ''
as $$
  with p as (
    select x.* from public.schedule_proposals x
    where x.id = p_proposal_id and public.can_see_proposal(x)
  ),
  mine as (
    select s.course_id, c.name from public.sections s
    join p on p.period_id = s.period_id and p.teacher_id = s.teacher_id
    join public.courses c on c.id = s.course_id
    where s.id = p_section_id and p_start < p_end
  ),
  others as (
    select o.*, c.name as course_name, public.summer_same_cycle(m.course_id, o.course_id) as cyc,
      (select count(distinct sa.survey_id)::int
         from public.summer_selections sa
         join public.summer_selections sb on sb.survey_id = sa.survey_id
         join public.summer_surveys sv on sv.id = sa.survey_id
        where sv.period_id = p.period_id
          and sa.course_id = m.course_id and sb.course_id = o.course_id
          and sa.withdrawn_at is null and sb.withdrawn_at is null) as shared
    from p cross join mine m
    join public.summer_other_slots(p.period_id, p.teacher_id) o
      on o.day_of_week = p_day and o.course_id <> m.course_id
     and public.timerange(o.start_time, o.end_time) && public.timerange(p_start, p_end)
    join public.courses c on c.id = o.course_id
  ),
  latest as (
    select distinct on (o.teacher_id) o.*
    from public.schedule_proposals o join p on o.period_id = p.period_id
    where o.status <> 'rechazada' and o.teacher_id <> p.teacher_id
    order by o.teacher_id, o.version desc
  ),
  found as (
    -- mismo ciclo, o alumnos en común
    select case when cyc is null then 'aviso' when committed then 'regla' else 'regla_borrador' end as severity,
      format('%s (docente %s) va de %s a %s. ', public.pretty_course_name(course_name),
             coalesce(teacher_name, 'por asignar'), to_char(start_time, 'HH24:MI'), to_char(end_time, 'HH24:MI'))
      || case
        when cyc is not null and committed then format('Es del mismo ciclo (%s) y ya está compartido, así que no pueden cruzarse.', cyc)
        when cyc is not null then format('Es del mismo ciclo (%s) y todavía no se comparte: el primero que comparta conserva la hora.', cyc)
        when shared = 1 then '1 alumno eligió los dos cursos.'
        else format('%s alumnos eligieron los dos cursos.', shared) end as message
    from others where cyc is not null or shared > 0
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
$$;
revoke all on function public.summer_check_slot(uuid, uuid, smallint, time, time, uuid) from public, anon;
grant execute on function public.summer_check_slot(uuid, uuid, smallint, time, time, uuid) to authenticated;
