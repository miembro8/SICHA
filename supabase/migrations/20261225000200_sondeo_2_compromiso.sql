-- SICHA · Sondeo 2: compromiso del alumno y datos que aparecen a medida que salen (Helfer, 25 dic)
-- 1. Cada curso elegido se marca «sí o sí» o «opcional». Ambos cuentan para el mínimo;
--    la demanda muestra el total y cada grupo por separado.
-- 2. El sondeo 2 puede empezar antes de que haya horarios: lo que falta sale «todavía no disponible».
--    Para cerrarlo sí deben estar publicados los horarios de los cursos que se abren.
-- 3. El admin puede devolver un horario ya publicado: el alumno ve «horario en revisión»
--    hasta que el docente lo publica otra vez.
-- 4. Precio estimado por alumno, en vivo (regla de Helfer): C = 8 · N · H / A
--    N = horas por semana del curso (8 semanas), H = costo de la hora dictada, A = total de alumnos del curso.
--    N y H los pone el admin; mientras falte uno, el precio sale «todavía no disponible».

-- ---------- 1. Compromiso ----------
alter table public.summer_selections
  add column if not exists commitment text check (commitment in ('seguro', 'opcional'));   -- null: aún no lo indica
alter table public.summer_demand_counts
  add column if not exists sure     int not null default 0 check (sure >= 0),
  add column if not exists optional int not null default 0 check (optional >= 0);

create or replace function public.bump_summer_demand()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_period uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.withdrawn_at is null then
    select period_id into v_period from public.summer_surveys where id = new.survey_id;
    insert into public.summer_demand_counts as d (period_id, course_id, interested, sure, optional)
    values (v_period, new.course_id, 1,
            (new.commitment is not distinct from 'seguro')::int, (new.commitment is not distinct from 'opcional')::int)
    on conflict (period_id, course_id) do update
      set interested = d.interested + 1, sure = d.sure + excluded.sure,
          optional = d.optional + excluded.optional, updated_at = now();
  end if;
  if tg_op in ('DELETE', 'UPDATE') and old.withdrawn_at is null then
    select period_id into v_period from public.summer_surveys where id = old.survey_id;
    update public.summer_demand_counts
       set interested = greatest(interested - 1, 0),
           sure       = greatest(sure - (old.commitment is not distinct from 'seguro')::int, 0),
           optional   = greatest(optional - (old.commitment is not distinct from 'opcional')::int, 0),
           updated_at = now()
     where period_id = v_period and course_id = old.course_id;
  end if;
  return null;
end $$;

create or replace trigger summer_selections_demand
  after insert or delete or update of course_id, withdrawn_at, commitment on public.summer_selections
  for each row execute function public.bump_summer_demand();

-- ---------- Precio estimado ----------
alter table public.academic_periods
  add column if not exists hour_cost numeric(10, 2) check (hour_cost > 0);      -- H; null: aún no definido
alter table public.summer_course_settings
  add column if not exists weekly_hours numeric(4, 1) check (weekly_hours > 0);  -- N; null: aún no definido

create or replace view public.v_summer_demand with (security_invoker = true) as
with counts as (
  select period_id, course_id, interested, sure, optional from public.summer_demand_counts
)
select
  ap.id                                                       as period_id,
  c.id                                                        as course_id,
  c.code                                                      as course_code,
  c.name                                                      as course_name,
  c.credits,
  coalesce(ct.interested, 0)                                  as interested,
  coalesce(scs.min_interested, ap.default_min_interested)     as min_interested,
  coalesce(scs.section_capacity, ap.default_section_capacity) as section_capacity,
  case
    when coalesce(ct.interested, 0) <  coalesce(scs.min_interested, ap.default_min_interested) then 'insuficiente'
    when coalesce(ct.interested, 0) =  coalesce(scs.min_interested, ap.default_min_interested) then 'minimo_alcanzado'
    else 'superior_al_minimo'
  end                                                         as demand_status,
  ceil(coalesce(ct.interested, 0)::numeric
       / coalesce(scs.section_capacity, ap.default_section_capacity))::int as projected_sections,
  coalesce(scs.status, 'en_sondeo')                           as course_status,
  ct.sure, ct.optional,
  scs.weekly_hours,
  round(8 * scs.weekly_hours * ap.hour_cost, 2)                  as price_total,
  round(8 * scs.weekly_hours * ap.hour_cost / nullif(ct.interested, 0), 2) as price_per_student
from public.academic_periods ap
join counts ct                 on ct.period_id = ap.id
join public.courses c          on c.id = ct.course_id
left join public.summer_course_settings scs
       on scs.period_id = ap.id and scs.course_id = c.id
where ap.type = 'verano'
union all
-- Cursos configurados por el admin que aún no tienen interesados
select ap.id, c.id, c.code, c.name, c.credits, 0,
       coalesce(scs.min_interested, ap.default_min_interested),
       coalesce(scs.section_capacity, ap.default_section_capacity),
       'insuficiente', 0, scs.status,
       0, 0, scs.weekly_hours, round(8 * scs.weekly_hours * ap.hour_cost, 2), null
from public.summer_course_settings scs
join public.academic_periods ap on ap.id = scs.period_id
join public.courses c on c.id = scs.course_id
where not exists (
  select 1 from public.summer_demand_counts d
  where d.period_id = scs.period_id and d.course_id = scs.course_id);

-- ---------- 2. Estado del horario de una sección, como lo ve el alumno ----------
alter table public.schedule_proposals add column if not exists returned_at timestamptz;
comment on column public.schedule_proposals.returned_at is
  'Verano: el admin devolvió un horario que los alumnos ya veían; se limpia cuando el docente lo publica otra vez';

create or replace function public.summer_section_status(p_section_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.proposal_slots ps
                 where ps.proposal_id = l.id and ps.section_id = s.id)
         and (l.status = 'aprobada' or l.shared_at is not null) then 'publicado'
    when l.returned_at is not null then 'en_revision'
    else 'no_disponible' end
  from public.sections s
  left join lateral (
    select p.* from public.schedule_proposals p
    where p.period_id = s.period_id and p.teacher_id = s.teacher_id and p.status <> 'rechazada'
    order by p.version desc limit 1) l on true
  where s.id = p_section_id
$$;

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
             'schedule_status', public.summer_section_status(s.id),
             'slots', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'day_of_week', ps.day_of_week, 'start_time', ps.start_time, 'end_time', ps.end_time,
                        'category', ps.category, 'classroom_name', cr.name) order by ps.day_of_week, ps.start_time)
               from latest l
               join public.proposal_slots ps on ps.proposal_id = l.id and ps.section_id = s.id and l.teacher_id = s.teacher_id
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

create or replace function public.my_summer_plan(p_period_id uuid)
returns table (course_id uuid, course_code text, course_name text, credits smallint,
               withdrawn boolean, course_status text, interested int, min_interested int,
               section_code text, teacher_name text, source text,
               day_of_week smallint, start_time time, end_time time, category text, classroom_name text)
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select se.course_id, se.withdrawn_at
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
  slots as (
    -- bloques aprobados
    select s.course_id, s.code as section_code, coalesce(pr.full_name, s.teacher_name) as teacher_name,
           'aprobado'::text as source, ss.day_of_week, ss.start_time, ss.end_time,
           ss.category::text, cr.name as classroom_name
    from public.sections s
    join public.section_slots ss on ss.section_id = s.id
    left join public.profiles pr on pr.id = s.teacher_id
    left join public.classrooms cr on cr.id = ss.classroom_id
    where s.period_id = p_period_id and s.is_open
      -- si hay una versión más nueva compartida o en revisión, se muestra esa
      and not exists (select 1 from latest l join public.proposal_slots ps on ps.proposal_id = l.id
                      where ps.section_id = s.id and l.status <> 'aprobada')
      -- devuelto al docente antes de publicar el horario guía: está en revisión, no se muestra el anterior
      and not (public.summer_section_status(s.id) = 'en_revision'
               and (select state::text from public.academic_periods where id = p_period_id) = 'cursos_confirmados')
    union all
    -- propuesta compartida o en revisión
    select s.course_id, s.code, coalesce(pr.full_name, s.teacher_name), 'propuesta',
           ps.day_of_week, ps.start_time, ps.end_time, ps.category::text, cr.name
    from latest l
    join public.proposal_slots ps on ps.proposal_id = l.id
    join public.sections s on s.id = ps.section_id and s.is_open
    left join public.profiles pr on pr.id = l.teacher_id
    left join public.classrooms cr on cr.id = ps.classroom_id
    where l.status <> 'aprobada'
  )
  select c.id, c.code, c.name, c.credits::smallint, m.withdrawn_at is not null,
         coalesce(scs.status::text, 'en_sondeo'),
         coalesce(d.interested, 0),
         coalesce(scs.min_interested, ap.default_min_interested)::int,
         sl.section_code, sl.teacher_name, sl.source,
         sl.day_of_week, sl.start_time, sl.end_time, sl.category, sl.classroom_name
  from mine m
  join public.courses c on c.id = m.course_id
  join public.academic_periods ap on ap.id = p_period_id
  left join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = m.course_id
  left join public.summer_demand_counts d on d.period_id = p_period_id and d.course_id = m.course_id
  left join slots sl on sl.course_id = m.course_id
  order by c.code, sl.day_of_week, sl.start_time
$$;

create or replace function public.share_summer_proposal(p_proposal_id uuid)
returns public.schedule_proposals language plpgsql security definer set search_path = ''
as $$
declare
  v   public.schedule_proposals;
  per public.academic_periods;
  bad text;
begin
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  if v.teacher_id <> auth.uid() and not public.is_admin() then raise exception 'Solo el docente puede compartirla'; end if;
  if v.status <> 'borrador' then raise exception 'Solo se comparte un borrador'; end if;
  select * into per from public.academic_periods where id = v.period_id;
  if per.type <> 'verano' then raise exception 'Compartir con alumnos es solo del verano'; end if;
  if per.state::text not in ('cursos_en_evaluacion', 'confirmacion_final', 'cursos_confirmados') then
    raise exception 'Ahora no se puede compartir el horario (etapa: %)', replace(per.state::text, '_', ' ');
  end if;

  select string_agg(public.pretty_course_name(c.name) || ' (sección ' || s.code || ')', ', ') into bad
  from public.sections s join public.courses c on c.id = s.course_id
  where s.period_id = v.period_id and s.teacher_id = v.teacher_id and s.is_open
    and not exists (select 1 from public.proposal_slots ps where ps.proposal_id = v.id and ps.section_id = s.id);
  if bad is not null then raise exception 'Falta poner el horario de: %', bad; end if;

  if exists (select 1 from public.check_proposal(v.id) where conflict_type = 'aula_ocupada') then
    raise exception 'Hay un aula ocupada a esa hora. Revisa la lista de cruces.';
  end if;
  select message into bad from public.summer_check_internal(v.id) where severity = 'regla' limit 1;
  if bad is not null then raise exception '%', bad; end if;

  update public.schedule_proposals set shared_at = now(), returned_at = null, updated_at = now()
   where id = v.id returning * into v;
  return v;
end $$;

-- Un horario que los alumnos ya ven no se edita: el admin lo devuelve primero.
-- Excepción: si le asignaron otra sección después, puede agregar su horario.
create or replace function public.replace_proposal_slots(p_proposal_id uuid, p_slots jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists (select 1 from public.schedule_proposals
                 where id = p_proposal_id and teacher_id = auth.uid() and status = 'borrador') then
    raise exception 'Solo puedes editar tus propuestas en borrador';
  end if;
  if exists (select 1 from public.schedule_proposals p
             join public.academic_periods ap on ap.id = p.period_id
             where p.id = p_proposal_id and p.shared_at is not null and ap.type = 'verano'
               and ap.state::text in ('confirmacion_final', 'cursos_confirmados')
               and not exists (select 1 from public.sections s
                               where s.period_id = p.period_id and s.teacher_id = p.teacher_id and s.is_open
                                 and not exists (select 1 from public.proposal_slots ps
                                                 where ps.proposal_id = p.id and ps.section_id = s.id))) then
    raise exception 'Los alumnos ya ven este horario. Si necesitas cambiarlo, pide al administrador que te lo devuelva.';
  end if;
  delete from public.proposal_slots where proposal_id = p_proposal_id;
  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category)
  select p_proposal_id, (x ->> 'section_id')::uuid, (x ->> 'day_of_week')::smallint,
         (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'classroom_id', '')::uuid, (x ->> 'category')::public.slot_category
  from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x;
  update public.schedule_proposals set updated_at = now(), shared_at = null where id = p_proposal_id;
end $$;

-- ---------- 3. Devolver un horario que los alumnos ya ven ----------
create or replace function public.return_summer_schedule(p_proposal_id uuid, p_comment text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.schedule_proposals;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede devolver un horario'; end if;
  if coalesce(trim(p_comment), '') = '' then raise exception 'Indica qué debe corregir el docente'; end if;
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found or v.status <> 'borrador' or v.shared_at is null then
    raise exception 'Solo se devuelve un horario que los alumnos ya ven';
  end if;
  update public.schedule_proposals
     set shared_at = null, returned_at = now(), updated_at = now() where id = v.id;
  insert into public.approval_log (proposal_id, actor_id, actor_role, action, from_status, to_status, comment)
  values (v.id, auth.uid(), public.my_role(), 'devolver', 'borrador', 'borrador', p_comment);
  perform public.notify(array[v.teacher_id], 'propuesta', 'El administrador te devolvió tu horario para corregirlo',
    p_comment, '/docente/horario');
end $$;

-- Si devuelve uno ya enviado como final, también pasa a revisión y se vuelve a publicar
create or replace function public.summer_mark_returned()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'aprobada' and new.status = 'borrador'
     and (select type from public.academic_periods where id = new.period_id) = 'verano' then
    new.shared_at := null;
    new.returned_at := now();
  end if;
  return new;
end $$;
create or replace trigger schedule_proposals_summer_returned
  before update of status on public.schedule_proposals
  for each row execute function public.summer_mark_returned();

-- ---------- Guardar la decisión: ahora con el compromiso de cada curso ----------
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

    if coalesce(v_item ->> 'commitment', '') not in ('seguro', 'opcional') then
      raise exception 'Marca si llevarás % sí o sí o si es opcional', coalesce(v_name, 'cada curso');
    end if;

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
    update public.summer_selections set commitment = v_item ->> 'commitment'
     where survey_id = v_survey and course_id = v_course
       and commitment is distinct from v_item ->> 'commitment';
    if exists (select 1 from public.summer_selections
               where survey_id = v_survey and course_id = v_course and withdrawn_at is null) then
      continue;
    end if;
    -- Plazo de cambio: retoma un curso que había dejado en el sondeo 2
    update public.summer_selections set withdrawn_at = null, readded_at = now()
     where survey_id = v_survey and course_id = v_course;
    if found then continue; end if;
    insert into public.summer_selections (survey_id, course_id, round, commitment, priority, has_failed, failed_count)
    values (v_survey, v_course, v_round, v_item ->> 'commitment',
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

-- ---------- Etapas ----------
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

  -- Cierre del sondeo 2: si algún curso no llega y otro sí, sus alumnos necesitan un plazo para cambiar
  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev = 'confirmacion_final' then
    -- El sondeo 2 puede empezar sin horarios, pero no terminar: nadie debe quedar inscrito a ciegas
    select string_agg(format('%s · Sección %s (%s)', public.pretty_course_name(c.name), s.code,
                             coalesce(pr.full_name, s.teacher_name, 'sin docente')), ', ' order by c.name, s.code)
      into missing
    from public.sections s
    join public.courses c on c.id = s.course_id
    join public.summer_course_settings scs
      on scs.period_id = s.period_id and scs.course_id = s.course_id and scs.status = 'confirmado'
    left join public.summer_demand_counts d on d.period_id = s.period_id and d.course_id = s.course_id
    left join public.profiles pr on pr.id = s.teacher_id
    where s.period_id = p_period_id and s.is_open
      and coalesce(d.interested, 0) >= coalesce(scs.min_interested, v.default_min_interested)
      and public.summer_section_status(s.id) <> 'publicado';
    if missing is not null then
      raise exception 'Falta que publiquen su horario: %', missing;
    end if;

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
        -- Fuera del horario del docente: si no, no podría enviar el de sus otros cursos
        delete from public.proposal_slots ps
         using public.schedule_proposals p, public.sections s
         where p.id = ps.proposal_id and p.status = 'borrador' and p.period_id = p_period_id
           and s.id = ps.section_id and s.course_id = r.course_id;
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
      'Decide qué cursos llevarás. Verás el docente, el horario y el precio de cada curso a medida que estén disponibles.' ||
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

revoke execute on function public.summer_section_status(uuid)         from public, anon;
revoke execute on function public.return_summer_schedule(uuid, text)  from public, anon;
revoke execute on function public.summer_mark_returned()              from public, anon, authenticated;
grant execute on function public.summer_section_status(uuid)          to authenticated;
grant execute on function public.return_summer_schedule(uuid, text)   to authenticated;
