-- SICHA · Sondeo 2 del verano (Helfer, 24 dic)
-- Reemplaza la «confirmación final»: con horarios y docentes a la vista, el alumno decide de nuevo.
-- Puede elegir cualquier curso abierto que le corresponda, aunque no haya votado en el sondeo 1 (máximo 2).
-- Al cerrar, el curso bajo el mínimo no se abre y sus alumnos tienen un plazo (lo pone el admin)
-- para pasar a otro curso que sí abre. El precio no se muestra por ahora.
-- El estado del periodo sigue siendo 'confirmacion_final' (Postgres no permite quitar valores de un enum).

-- ---------- Qué se eligió en cada sondeo ----------
-- round = 1: elegido en el sondeo 1 (si luego lo deja, queda withdrawn_at para el análisis)
-- round = 2: agregado en el sondeo 2 (si lo quita, se borra)
-- round = 3: agregado en el plazo de cambio, en lugar de un curso que no llegó al mínimo
alter table public.summer_selections
  add column if not exists round smallint not null default 1 check (round in (1, 2, 3)),
  -- lo dejó en el sondeo 2 y lo retomó en el plazo de cambio
  add column if not exists readded_at timestamptz;
alter table public.summer_selections drop constraint summer_selections_survey_id_priority_key;
alter table public.summer_selections
  add constraint summer_selections_survey_round_priority_key
  unique (survey_id, round, priority) deferrable initially deferred;

alter table public.academic_periods add column if not exists change_closes_at timestamptz;
comment on column public.academic_periods.change_closes_at is
  'Verano: hasta cuándo los alumnos de un curso que no llegó al mínimo en el sondeo 2 pueden pasar a otro que sí abre';
-- Se marca solo cuando el recuento del sondeo 2 cierra el curso (no cuando el admin lo descarta antes)
alter table public.summer_course_settings add column if not exists dropped_at timestamptz;

create or replace function public.summer_round2_is_open(p_period_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select type = 'verano' and state::text = 'confirmacion_final'
           and (confirmation_closes_at is null or now() < confirmation_closes_at)
    from public.academic_periods where id = p_period_id
  ), false)
$$;

-- Cuántos cursos puede reemplazar el alumno en el plazo de cambio (0 si no le toca o ya cerró)
create or replace function public.summer_change_slots(p_period_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.academic_periods ap
  join public.summer_surveys sv on sv.period_id = ap.id and sv.student_id = auth.uid()
  join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
  join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = se.course_id
       and scs.status = 'descartado' and scs.dropped_at is not null
  where ap.id = p_period_id and ap.type = 'verano' and ap.state::text = 'cursos_confirmados'
    and now() < ap.change_closes_at
$$;

-- ---------- Cursos abiertos que le corresponden al alumno, con docente y horario ----------
create or replace function public.summer_round2_options(p_period_id uuid)
returns table (course_id uuid, course_code text, course_name text, credits int, cycle smallint,
               course_type text, prerequisites jsonb, interested int, min_interested int,
               selected boolean, locked boolean, declared_prereqs uuid[], has_failed boolean, failed_count int, sections jsonb)
language sql stable security definer set search_path = ''
as $$
  with per as (
    select * from public.academic_periods
    where id = p_period_id and type = 'verano' and state::text in ('confirmacion_final', 'cursos_confirmados')
  ),
  mine as (
    select se.*
    from public.summer_selections se
    join public.summer_surveys sv on sv.id = se.survey_id
    where sv.period_id = p_period_id and sv.student_id = auth.uid()
  ),
  latest as (
    select distinct on (p.teacher_id) p.*
    from public.schedule_proposals p
    where p.period_id = p_period_id and p.status <> 'rechazada'
      and (p.status <> 'borrador' or p.shared_at is not null)
    order by p.teacher_id, p.version desc
  ),
  secs as (
    select s.course_id,
           jsonb_agg(jsonb_build_object(
             'section_code', s.code,
             'teacher_name', coalesce(pr.full_name, s.teacher_name),
             'slots', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'day_of_week', ps.day_of_week, 'start_time', ps.start_time, 'end_time', ps.end_time,
                        'category', ps.category, 'classroom_name', cr.name) order by ps.day_of_week, ps.start_time)
               from latest l
               join public.proposal_slots ps on ps.proposal_id = l.id and ps.section_id = s.id
               left join public.classrooms cr on cr.id = ps.classroom_id), '[]'::jsonb)
           ) order by s.code) as sections
    from public.sections s
    left join public.profiles pr on pr.id = s.teacher_id
    where s.period_id = p_period_id and s.is_open
    group by s.course_id
  )
  select c.id, c.code, c.name, c.credits::int, v.cycle, v.course_type::text, coalesce(v.prerequisites, '[]'::jsonb),
         coalesce(d.interested, 0), coalesce(scs.min_interested, per.default_min_interested)::int,
         m.id is not null and m.withdrawn_at is null,
         -- en el plazo de cambio, los cursos que ya tenía y sí abren quedan fijos
         per.state::text = 'cursos_confirmados' and m.id is not null and m.withdrawn_at is null
           and m.round < 3 and m.readded_at is null,
         coalesce((select array_agg(q.prerequisite_id) from public.summer_selection_prereqs q
                   where q.selection_id = m.id and q.declared_approved), '{}'),
         coalesce(m.has_failed, false), coalesce(m.failed_count, 0)::int,
         secs.sections
  from per
  join public.summer_course_settings scs on scs.period_id = per.id and scs.status = 'confirmado'
  join secs on secs.course_id = scs.course_id
  join public.courses c on c.id = scs.course_id
  left join public.v_plan_courses v on v.course_id = c.id
       and v.school_id = (select school_id from public.my_academic_context(p_period_id))
  left join mine m on m.course_id = c.id
  left join public.summer_demand_counts d on d.period_id = per.id and d.course_id = c.id
  where exists (select 1 from public.my_eligible_courses(p_period_id) e where e.course_id = c.id)
     or (m.id is not null and m.withdrawn_at is null)
  order by v.cycle nulls last, c.code
$$;

-- ---------- Créditos: también se pueden declarar o corregir en el sondeo 2 ----------
create or replace function public.save_summer_round2_credits(p_period_id uuid, p_declared_recent_credits int)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_survey uuid;
  v_bad    text;
begin
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes participan del sondeo'; end if;
  if not public.summer_round2_is_open(p_period_id) then raise exception 'El sondeo 2 está cerrado'; end if;

  insert into public.summer_surveys (period_id, student_id, declared_recent_credits)
  values (p_period_id, auth.uid(), coalesce(p_declared_recent_credits, 0))
  on conflict (period_id, student_id) do update
    set declared_recent_credits = excluded.declared_recent_credits, updated_at = now()
  returning id into v_survey;

  select string_agg(public.pretty_course_name(c.name), ', ') into v_bad
  from public.summer_selections se
  join public.courses c on c.id = se.course_id
  join public.summer_course_settings scs
    on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
  where se.survey_id = v_survey and se.withdrawn_at is null
    and not exists (select 1 from public.my_eligible_courses(p_period_id) e where e.course_id = se.course_id);
  if v_bad is not null then
    raise exception 'Con esos créditos ya no puedes llevar: %. Quítalo, guarda tu decisión y vuelve a corregir los créditos.', v_bad;
  end if;
end $$;

-- ---------- Guardar la decisión del sondeo 2 ----------
-- p_courses: [{course_id, has_failed, failed_count, prerequisites: [{prerequisite_id, declared_approved}]}]
-- Una lista vacía significa «no llevaré ningún curso».
-- En el plazo de cambio la usan solo los alumnos de un curso que no llegó al mínimo:
-- conservan sus demás cursos y agregan uno por cada curso que se cerró.
create or replace function public.submit_summer_round2(p_period_id uuid, p_courses jsonb)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_period public.academic_periods;
  v_survey uuid;
  v_ids    uuid[];
  v_item   jsonb;
  v_course uuid;
  v_name   text;
  v_sel    uuid;
  v_missing text;
  v_change  int := 0;          -- cursos que puede reemplazar (plazo de cambio)
  v_round   smallint := 2;
  v_kept    uuid[];
begin
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes participan del sondeo'; end if;
  if not public.summer_round2_is_open(p_period_id) then
    v_change := public.summer_change_slots(p_period_id);
    if v_change = 0 then raise exception 'El sondeo 2 está cerrado'; end if;
    v_round := 3;
  end if;
  select * into v_period from public.academic_periods where id = p_period_id;

  if p_courses is null or jsonb_typeof(p_courses) <> 'array' then raise exception 'Lista de cursos no válida'; end if;
  select coalesce(array_agg(distinct (c ->> 'course_id')::uuid), '{}') into v_ids from jsonb_array_elements(p_courses) c;
  if cardinality(v_ids) <> jsonb_array_length(p_courses) then raise exception 'Hay un curso repetido'; end if;
  if cardinality(v_ids) > v_period.max_courses_per_student then
    raise exception 'Puedes elegir como máximo % cursos', v_period.max_courses_per_student;
  end if;

  insert into public.summer_surveys (period_id, student_id) values (p_period_id, auth.uid())
  on conflict (period_id, student_id) do update set updated_at = now()
  returning id into v_survey;

  if v_round = 3 then
    select coalesce(array_agg(se.course_id), '{}') into v_kept
    from public.summer_selections se
    join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id
         and scs.status = 'confirmado'
    where se.survey_id = v_survey and se.withdrawn_at is null and se.round < 3 and se.readded_at is null;
    if not (v_kept <@ v_ids) then
      raise exception 'En este plazo solo puedes reemplazar el curso que no se abrió; los demás se mantienen';
    end if;
    if cardinality(v_ids) - cardinality(v_kept) > v_change then
      raise exception 'Puedes agregar solo % curso(s), en lugar de los que no se abrieron', v_change;
    end if;
  end if;

  for v_item in select * from jsonb_array_elements(p_courses) loop
    v_course := (v_item ->> 'course_id')::uuid;
    select public.pretty_course_name(name) into v_name from public.courses where id = v_course;

    if not exists (select 1 from public.summer_course_settings scs
                   join public.sections s on s.period_id = scs.period_id and s.course_id = scs.course_id and s.is_open
                   where scs.period_id = p_period_id and scs.course_id = v_course and scs.status = 'confirmado') then
      raise exception '% no está entre los cursos abiertos', coalesce(v_name, 'El curso');
    end if;

    select id into v_sel from public.summer_selections
     where survey_id = v_survey and course_id = v_course;   -- null si es nuevo para el alumno

    if not exists (select 1 from public.my_eligible_courses(p_period_id) e where e.course_id = v_course)
       and not exists (select 1 from public.summer_selections where id = v_sel and withdrawn_at is null) then
      raise exception '% no está disponible para tu ciclo o plan', v_name;
    end if;

    -- Prerrequisitos: declarados ahora, o ya declarados cuando eligió el curso
    select string_agg(public.pretty_course_name(p.name), ', ') into v_missing
    from public.v_plan_courses v
    cross join lateral jsonb_array_elements(v.prerequisites) pr
    join public.courses p on p.id = (pr ->> 'id')::uuid
    where v.course_id = v_course
      and v.school_id = (select school_id from public.my_academic_context(p_period_id))
      and not exists (select 1 from jsonb_array_elements(coalesce(v_item -> 'prerequisites', '[]')) d
                      where (d ->> 'prerequisite_id')::uuid = p.id and (d ->> 'declared_approved')::boolean)
      and not exists (select 1 from public.summer_selection_prereqs q
                      where q.selection_id = v_sel and q.prerequisite_id = p.id and q.declared_approved);
    if v_missing is not null then
      raise exception 'Para llevar % debes haber aprobado: %', v_name, v_missing;
    end if;

    if exists (select 1 from public.v_plan_courses v
               cross join lateral jsonb_array_elements(v.prerequisites) pr
               where v.course_id = v_course
                 and v.school_id = (select school_id from public.my_academic_context(p_period_id))
                 and (pr ->> 'id')::uuid = any (v_ids)) then
      raise exception 'No puedes llevar % junto con su prerrequisito', v_name;
    end if;
  end loop;

  -- Lo agregado desde el sondeo 2 que ya no quiere, se borra; lo del sondeo 1 queda como retirado.
  -- Los cursos del sondeo 1 que no se abren no se tocan: no son parte de esta decisión.
  delete from public.summer_selections
   where survey_id = v_survey and round >= v_round and not (course_id = any (v_ids));
  if v_round = 2 then
    update public.summer_selections se
       set withdrawn_at = case when se.course_id = any (v_ids) then null else now() end, readded_at = null
     where se.survey_id = v_survey and se.round = 1
       and (se.withdrawn_at is null) is distinct from (se.course_id = any (v_ids))
       and exists (select 1 from public.summer_course_settings scs
                   where scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado');
  else
    update public.summer_selections
       set withdrawn_at = now(), readded_at = null
     where survey_id = v_survey and readded_at is not null and withdrawn_at is null
       and not (course_id = any (v_ids));
  end if;

  for v_item in select * from jsonb_array_elements(p_courses) loop
    v_course := (v_item ->> 'course_id')::uuid;
    if exists (select 1 from public.summer_selections
               where survey_id = v_survey and course_id = v_course and withdrawn_at is null) then
      continue;
    end if;
    -- Plazo de cambio: retoma un curso que había dejado en el sondeo 2
    update public.summer_selections set withdrawn_at = null, readded_at = now()
     where survey_id = v_survey and course_id = v_course;
    if found then continue; end if;
    insert into public.summer_selections (survey_id, course_id, round, priority, has_failed, failed_count)
    values (v_survey, v_course, v_round,
            (select min(g) from generate_series(1, 2) g
              where not exists (select 1 from public.summer_selections x
                                where x.survey_id = v_survey and x.round = v_round and x.priority = g)),
            coalesce((v_item ->> 'has_failed')::boolean, false),
            coalesce((v_item ->> 'failed_count')::smallint, 0))
    returning id into v_sel;
    insert into public.summer_selection_prereqs (selection_id, prerequisite_id, declared_approved)
    select v_sel, (d ->> 'prerequisite_id')::uuid, (d ->> 'declared_approved')::boolean
    from jsonb_array_elements(coalesce(v_item -> 'prerequisites', '[]')) d;
  end loop;

  update public.summer_surveys set final_confirmed_at = now(), updated_at = now() where id = v_survey;
  return cardinality(v_ids);
end $$;

-- ---------- Etapas: avisos, recuento y plazo de cambio ----------
create or replace function public.set_period_state(
  p_period_id uuid, p_state public.period_state, p_comment text default null)
returns public.academic_periods language plpgsql security definer set search_path = ''
as $$
declare
  v    public.academic_periods;
  prev text;
  r    record;
  missing text;
  participants uuid[];
  v_change text;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  if p_state::text = 'sugerencias' then raise exception 'El verano ya no tiene etapa de sugerencias'; end if;

  select * into v from public.academic_periods where id = p_period_id;
  if not found then raise exception 'Periodo no encontrado'; end if;
  prev := v.state::text;

  -- Después de esta etapa el docente ya no puede compartir: el alumno decidiría sin ver el horario
  if v.type = 'verano' and p_state::text = 'confirmacion_final' and prev = 'cursos_en_evaluacion' then
    select string_agg(format('%s · Sección %s (%s)', public.pretty_course_name(c.name), s.code,
                             coalesce(pr.full_name, s.teacher_name, 'sin docente')), ', ' order by c.name, s.code)
      into missing
    from public.sections s
    join public.courses c on c.id = s.course_id
    left join public.profiles pr on pr.id = s.teacher_id
    where s.period_id = p_period_id and s.is_open
      and not exists (select 1 from public.schedule_proposals p
                      join public.proposal_slots ps on ps.proposal_id = p.id and ps.section_id = s.id
                      where p.period_id = p_period_id and p.teacher_id = s.teacher_id
                        and p.status = 'borrador' and p.shared_at is not null);
    if missing is not null then
      raise exception 'Falta que compartan su horario con los alumnos: %', missing;
    end if;
  end if;

  -- Cierre del sondeo 2: si algún curso no llega y otro sí, sus alumnos necesitan un plazo para cambiar
  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev = 'confirmacion_final' then
    select string_agg(public.pretty_course_name(c.name), ', ' order by c.name)
             filter (where coalesce(d.interested, 0) < coalesce(scs.min_interested, v.default_min_interested))
      into missing
    from public.summer_course_settings scs
    join public.courses c on c.id = scs.course_id
    left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
    where scs.period_id = p_period_id and scs.status = 'confirmado'
    having bool_or(coalesce(d.interested, 0) >= coalesce(scs.min_interested, v.default_min_interested));
    if missing is not null and (v.change_closes_at is null or v.change_closes_at <= now()) then
      raise exception 'No llegan al mínimo: %. Antes pon la fecha del «Plazo para cambiar de curso», para que esos alumnos puedan pasar a otro.', missing;
    end if;
    if missing is not null then
      v_change := ' Puedes pasar a otro curso que sí se abre hasta el '
        || to_char(v.change_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') || '.';
    end if;
  end if;

  update public.academic_periods set state = p_state where id = p_period_id returning * into v;

  update public.period_state_history set comment = p_comment
   where id = (select max(id) from public.period_state_history where period_id = p_period_id);

  participants := array(select student_id from public.summer_surveys where period_id = p_period_id);

  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev = 'confirmacion_final' then
    for r in
      select scs.course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
             coalesce(scs.min_interested, v.default_min_interested) as m
      from public.summer_course_settings scs
      join public.courses c on c.id = scs.course_id
      left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
      where scs.period_id = p_period_id and scs.status = 'confirmado'
    loop
      if r.n < r.m then
        update public.summer_course_settings
           set status = 'descartado', sections_opened = null, dropped_at = now(), updated_at = now(),
               note = format('No alcanzó el mínimo en el sondeo 2 (%s de %s)', r.n, r.m)
         where period_id = p_period_id and course_id = r.course_id;
        update public.sections set is_open = false where period_id = p_period_id and course_id = r.course_id;
        perform public.notify(
          array(select teacher_id from public.sections where period_id = p_period_id and course_id = r.course_id),
          'sondeo', r.name || ' no se abrirá este verano',
          format('En el sondeo 2 quedaron %s de %s alumnos necesarios.', r.n, r.m), '/docente/horario');
        perform public.notify(
          array(select sv.student_id from public.summer_selections se
                join public.summer_surveys sv on sv.id = se.survey_id
                where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
          'sondeo', r.name || ' no se abrirá este verano',
          format('En el sondeo 2 quedaron %s de %s alumnos necesarios.', r.n, r.m) || coalesce(v_change, ''), '/verano');
      else
        perform public.notify(
          array(select teacher_id from public.sections where period_id = p_period_id and course_id = r.course_id and is_open),
          'propuesta', r.name || ' se abre: ya puedes enviar tu horario final',
          format('Quedaron %s alumnos en el sondeo 2.', r.n), '/docente/horario');
      end if;
    end loop;
  end if;

  if p_state::text = 'confirmacion_final' then
    perform public.notify(
      -- a todos: también puede elegir quien no votó en el sondeo 1
      array(select id from public.profiles where role = 'student' and is_active), 'sondeo', v.name || ': sondeo 2',
      'Ya puedes ver el docente y el horario de los cursos que podrían abrirse. Decide cuáles llevarías.' ||
        coalesce(' Cierra el ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), ''),
      '/verano');
  elsif p_state::text in ('sondeo_abierto', 'sondeo_cerrado', 'cursos_confirmados', 'horario_publicado') then
    perform public.notify(
      case when v.type = 'verano' and p_state::text in ('cursos_confirmados', 'horario_publicado')
           then participants
           else array(select id from public.profiles where role = 'student' and is_active) end,
      case when v.type = 'verano' then 'sondeo' else 'horario' end,
      v.name || ': ' || replace(p_state::text, '_', ' '),
      case p_state::text
        when 'sondeo_abierto' then 'Ya puedes elegir tus cursos.' ||
             coalesce(' Cierra el ' || to_char(v.survey_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')
        when 'sondeo_cerrado' then 'El sondeo cerró. Ya no se aceptan cambios.'
        when 'cursos_confirmados' then 'Revisa qué cursos se abrirán.'
        else case when v.type = 'verano' then 'Ya está tu horario guía de verano.'
                  else 'El horario oficial ya está publicado.' end end,
      case when v.type = 'verano' then '/verano' else '/horarios' end);
  end if;
  return v;
end $$;

create or replace function public.summer_guard_submit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  per public.academic_periods;
  bad text;
begin
  if not (old.status = 'borrador' and new.status = 'aprobada') then return new; end if;
  select * into per from public.academic_periods where id = new.period_id;
  if per.type <> 'verano' then return new; end if;

  if per.state::text <> 'cursos_confirmados' then
    raise exception 'En verano se envía el horario cuando termina el sondeo 2 de los alumnos';
  end if;
  if new.shared_at is null then
    raise exception 'Primero comparte tu horario con los alumnos';
  end if;
  select string_agg(distinct c.code, ', ') into bad
  from public.proposal_slots ps
  join public.sections s on s.id = ps.section_id
  join public.courses c on c.id = s.course_id
  left join public.summer_course_settings scs on scs.period_id = s.period_id and scs.course_id = s.course_id
  where ps.proposal_id = new.id and (not s.is_open or coalesce(scs.status::text, '') <> 'confirmado');
  if bad is not null then raise exception 'Estos cursos no se abren: %. Quítalos de tu propuesta.', bad; end if;
  select message into bad from public.summer_check_internal(new.id) where severity = 'regla' limit 1;
  if bad is not null then raise exception '%', bad; end if;
  return new;
end $$;

drop function if exists public.confirm_summer_courses(uuid, uuid[]);

revoke execute on function public.summer_round2_is_open(uuid)            from public, anon;
revoke execute on function public.summer_change_slots(uuid)              from public, anon;
revoke execute on function public.summer_round2_options(uuid)            from public, anon;
revoke execute on function public.save_summer_round2_credits(uuid, int)  from public, anon;
revoke execute on function public.submit_summer_round2(uuid, jsonb)      from public, anon;
grant execute on function public.summer_round2_is_open(uuid)             to authenticated;
grant execute on function public.summer_change_slots(uuid)               to authenticated;
grant execute on function public.summer_round2_options(uuid)             to authenticated;
grant execute on function public.save_summer_round2_credits(uuid, int)   to authenticated;
grant execute on function public.submit_summer_round2(uuid, jsonb)       to authenticated;
