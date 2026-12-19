-- =====================================================================
-- SICHA · 13b · Verano: horario compartido con los alumnos, sugerencias,
--               confirmación final y regla de no cruce por ciclo.
-- Acordado con Helfer (10 dic 2026):
--   * En verano la sección real la asigna la matrícula oficial de la UNI;
--     SICHA solo estima alumnos por curso y da un horario guía.
--   * El docente es libre; SICHA solo impone REGLAS GENERALES. Por ahora una:
--     no puede haber cruces entre cursos obligatorios del mismo ciclo del plan
--     (misma escuela). Lo demás (alumnos en común, aulas) son avisos.
--   * Orden: el docente comparte su horario → los alumnos sugieren → el docente
--     acepta o rechaza → el alumno confirma si se queda o se va → recuento final
--     (el curso bajo el mínimo no se abre) → cadena jefe → director → decano.
-- =====================================================================

-- ---------- Columnas nuevas ----------
alter table public.academic_periods
  add column if not exists suggestions_close_at  timestamptz,
  add column if not exists confirmation_closes_at timestamptz;

alter table public.schedule_proposals
  add column if not exists shared_at timestamptz;   -- verano: visible para los alumnos

alter table public.summer_selections
  add column if not exists withdrawn_at timestamptz; -- verano: el alumno se retiró en la confirmación final

alter table public.summer_surveys
  add column if not exists final_confirmed_at timestamptz;

-- ---------- El contador de demanda no cuenta a los que se retiraron ----------
create or replace function public.bump_summer_demand()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_period uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.withdrawn_at is null then
    select period_id into v_period from public.summer_surveys where id = new.survey_id;
    insert into public.summer_demand_counts (period_id, course_id, interested)
    values (v_period, new.course_id, 1)
    on conflict (period_id, course_id)
    do update set interested = public.summer_demand_counts.interested + 1, updated_at = now();
  end if;
  if tg_op in ('DELETE', 'UPDATE') and old.withdrawn_at is null then
    select period_id into v_period from public.summer_surveys where id = old.survey_id;
    update public.summer_demand_counts
       set interested = greatest(interested - 1, 0), updated_at = now()
     where period_id = v_period and course_id = old.course_id;
  end if;
  return null;
end $$;

drop trigger if exists summer_selections_demand on public.summer_selections;
create trigger summer_selections_demand
  after insert or delete or update of course_id, withdrawn_at on public.summer_selections
  for each row execute function public.bump_summer_demand();

-- ---------- Sugerencias de los alumnos sobre el horario propuesto ----------
create table if not exists public.summer_suggestions (
  id             uuid primary key default gen_random_uuid(),
  period_id      uuid not null references public.academic_periods (id) on delete cascade,
  course_id      uuid not null references public.courses (id),
  student_id     uuid not null references public.profiles (id) on delete cascade,
  proposed_day   smallint check (proposed_day between 1 and 7),
  proposed_start time,
  proposed_end   time,
  comment        text check (char_length(comment) <= 500),
  status         text not null default 'pendiente' check (status in ('pendiente', 'aceptada', 'rechazada')),
  teacher_reply  text check (char_length(teacher_reply) <= 500),
  resolved_by    uuid references public.profiles (id),
  resolved_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (period_id, course_id, student_id),
  check (proposed_start is null or proposed_end is null or proposed_start < proposed_end)
);
create index if not exists summer_suggestions_course_idx on public.summer_suggestions (period_id, course_id);

alter table public.summer_suggestions enable row level security;
drop policy if exists summer_suggestions_read on public.summer_suggestions;
create policy summer_suggestions_read on public.summer_suggestions for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_staff()));
-- Escritura solo por las funciones de abajo.

-- ---------- Regla general: cursos obligatorios del mismo ciclo ----------
-- Devuelve el ciclo si ambos cursos son obligatorios del mismo ciclo en el
-- plan vigente de alguna escuela; null si no.
create or replace function public.summer_same_cycle(p_a uuid, p_b uuid)
returns smallint language sql stable security definer set search_path = ''
as $$
  select pa.cycle::smallint
  from public.v_plan_courses pa
  join public.v_plan_courses pb
    on pb.school_id = pa.school_id and pb.cycle = pa.cycle
  where pa.course_id = p_a and pb.course_id = p_b
    and pa.course_type = 'obligatorio' and pb.course_type = 'obligatorio'
  limit 1
$$;

-- Horario vigente de los demás docentes del periodo: su propuesta más reciente
-- (no rechazada) o, si no tienen, los bloques aprobados. `committed` indica si
-- ese horario ya fue compartido, enviado o aprobado (un borrador privado solo da avisos).
create or replace function public.summer_other_slots(p_period_id uuid, p_exclude_teacher uuid)
returns table (section_id uuid, course_id uuid, teacher_name text, day_of_week smallint,
               start_time time, end_time time, committed boolean)
language sql stable security definer set search_path = ''
as $$
  with latest as (
    select distinct on (p.teacher_id) p.*
    from public.schedule_proposals p
    where p.period_id = p_period_id and p.status <> 'rechazada'
      and p.teacher_id is distinct from p_exclude_teacher
    order by p.teacher_id, p.version desc
  )
  select ps.section_id, s.course_id, coalesce(pr.full_name, s.teacher_name),
         ps.day_of_week, ps.start_time, ps.end_time,
         (l.status <> 'borrador' or l.shared_at is not null)
  from latest l
  join public.proposal_slots ps on ps.proposal_id = l.id
  join public.sections s on s.id = ps.section_id and s.is_open
  left join public.profiles pr on pr.id = l.teacher_id
  union all
  select s.id, s.course_id, coalesce(pr.full_name, s.teacher_name),
         ss.day_of_week, ss.start_time, ss.end_time, true
  from public.sections s
  join public.section_slots ss on ss.section_id = s.id
  left join public.profiles pr on pr.id = s.teacher_id
  where s.period_id = p_period_id and s.is_open
    and s.teacher_id is distinct from p_exclude_teacher
    and not exists (select 1 from latest l join public.proposal_slots ps on ps.proposal_id = l.id
                    where ps.section_id = s.id)
$$;

-- Revisión de una propuesta de verano.
--   severity 'regla': cruce con un curso obligatorio del mismo ciclo (impide compartir y enviar)
--   severity 'aviso': cruce con alumnos en común, o con un borrador aún no compartido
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
    case when cyc is not null and committed then 'regla' else 'aviso' end,
    ca.code, cb.code, teacher_name, day_of_week, st, en, shared,
    case
      when cyc is not null and committed then
        format('%s y %s son del ciclo %s: no pueden cruzarse (regla general).', ca.code, cb.code, cyc)
      when cyc is not null then
        format('%s y %s son del ciclo %s. El horario de %s aún es un borrador: coordinen antes de compartir.',
               ca.code, cb.code, cyc, coalesce(teacher_name, 'el otro docente'))
      else
        format('%s alumno(s) eligieron %s y %s, y sus horarios se cruzan.', shared, ca.code, cb.code)
    end
  from scored
  join public.courses ca on ca.id = scored.a
  join public.courses cb on cb.id = scored.b
  where cyc is not null or shared > 0
$$;

create or replace function public.summer_check_proposal(p_proposal_id uuid)
returns table (severity text, my_course text, other_course text, other_teacher text,
               day_of_week smallint, start_time time, end_time time, students int, message text)
language sql stable security definer set search_path = ''
as $$
  select x.* from public.schedule_proposals p
  cross join lateral public.summer_check_internal(p.id) x
  where p.id = p_proposal_id and public.can_see_proposal(p)
$$;

-- ---------- Compartir el horario con los alumnos ----------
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
  if per.state::text not in ('cursos_en_evaluacion', 'sugerencias') then
    raise exception 'Ahora no se puede compartir el horario (etapa: %)', replace(per.state::text, '_', ' ');
  end if;

  select string_agg(c.code || ' ' || s.code, ', ') into bad
  from public.sections s join public.courses c on c.id = s.course_id
  where s.period_id = v.period_id and s.teacher_id = v.teacher_id and s.is_open
    and not exists (select 1 from public.proposal_slots ps where ps.proposal_id = v.id and ps.section_id = s.id);
  if bad is not null then raise exception 'Falta poner el horario de: %', bad; end if;

  if exists (select 1 from public.check_proposal(v.id) where conflict_type = 'aula_ocupada') then
    raise exception 'Hay un aula ocupada a esa hora. Revisa la lista de cruces.';
  end if;
  select message into bad from public.summer_check_internal(v.id) where severity = 'regla' limit 1;
  if bad is not null then raise exception '%', bad; end if;

  update public.schedule_proposals set shared_at = now(), updated_at = now()
   where id = v.id returning * into v;

  -- Si ya está abierta la etapa de sugerencias, avisar a los alumnos del curso
  if per.state::text = 'sugerencias' then
    perform public.notify(array(
      select distinct sv.student_id from public.summer_selections se
      join public.summer_surveys sv on sv.id = se.survey_id
      join public.sections s on s.course_id = se.course_id and s.period_id = v.period_id
      where sv.period_id = v.period_id and s.teacher_id = v.teacher_id and se.withdrawn_at is null),
      'sondeo', 'Ya puedes ver el horario propuesto de tu curso de verano',
      'Revísalo y, si quieres, envía una sugerencia.', '/verano');
  end if;
  return v;
end $$;

-- Al editar un borrador de verano ya compartido, deja de estar compartido
-- (hay que volver a compartirlo, y así se revisan otra vez las reglas).
create or replace function public.replace_proposal_slots(p_proposal_id uuid, p_slots jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists (select 1 from public.schedule_proposals
                 where id = p_proposal_id and teacher_id = auth.uid() and status = 'borrador') then
    raise exception 'Solo puedes editar tus propuestas en borrador';
  end if;
  delete from public.proposal_slots where proposal_id = p_proposal_id;
  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category)
  select p_proposal_id, (x ->> 'section_id')::uuid, (x ->> 'day_of_week')::smallint,
         (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'classroom_id', '')::uuid, (x ->> 'category')::public.slot_category
  from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x;
  update public.schedule_proposals set updated_at = now(), shared_at = null where id = p_proposal_id;
end $$;

-- ---------- En verano, «Enviar a aprobación» solo tras el recuento final ----------
create or replace function public.summer_guard_submit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  per public.academic_periods;
  bad text;
begin
  if not (old.status = 'borrador' and new.status = 'pendiente_jefe') then return new; end if;
  select * into per from public.academic_periods where id = new.period_id;
  if per.type <> 'verano' then return new; end if;

  if per.state::text <> 'cursos_confirmados' then
    raise exception 'En verano se envía a aprobación después de las sugerencias y la confirmación final de los alumnos';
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

drop trigger if exists schedule_proposals_summer_guard on public.schedule_proposals;
create trigger schedule_proposals_summer_guard
  before update of status on public.schedule_proposals
  for each row execute function public.summer_guard_submit();

-- ---------- Lo que ve el alumno: sus cursos con el horario propuesto ----------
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

-- ---------- Sugerencias: enviar, borrar, ver agrupadas, responder ----------
create or replace function public.submit_summer_suggestion(
  p_period_id uuid, p_course_id uuid,
  p_day smallint default null, p_start time default null, p_end time default null,
  p_comment text default null)
returns public.summer_suggestions language plpgsql security definer set search_path = ''
as $$
declare
  per public.academic_periods;
  v   public.summer_suggestions;
begin
  select * into per from public.academic_periods where id = p_period_id;
  if per.state::text <> 'sugerencias' or (per.suggestions_close_at is not null and now() >= per.suggestions_close_at) then
    raise exception 'La etapa de sugerencias está cerrada';
  end if;
  if not exists (select 1 from public.summer_selections se
                 join public.summer_surveys sv on sv.id = se.survey_id
                 where sv.period_id = p_period_id and sv.student_id = auth.uid()
                   and se.course_id = p_course_id and se.withdrawn_at is null) then
    raise exception 'Solo puedes sugerir sobre los cursos que elegiste';
  end if;
  if p_day is null and nullif(trim(coalesce(p_comment, '')), '') is null then
    raise exception 'Indica un día y hora, o escribe un comentario';
  end if;
  if p_day is not null and (p_start is null or p_end is null or p_start >= p_end) then
    raise exception 'Revisa la hora de inicio y de fin';
  end if;

  insert into public.summer_suggestions (period_id, course_id, student_id, proposed_day, proposed_start, proposed_end, comment)
  values (p_period_id, p_course_id, auth.uid(), p_day, p_start, p_end, nullif(trim(p_comment), ''))
  on conflict (period_id, course_id, student_id) do update
    set proposed_day = excluded.proposed_day, proposed_start = excluded.proposed_start,
        proposed_end = excluded.proposed_end, comment = excluded.comment,
        status = 'pendiente', teacher_reply = null, resolved_by = null, resolved_at = null,
        updated_at = now()
  returning * into v;
  return v;
end $$;

create or replace function public.delete_summer_suggestion(p_period_id uuid, p_course_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select state::text from public.academic_periods where id = p_period_id) <> 'sugerencias' then
    raise exception 'La etapa de sugerencias está cerrada';
  end if;
  delete from public.summer_suggestions
   where period_id = p_period_id and course_id = p_course_id and student_id = auth.uid() and status = 'pendiente';
end $$;

-- Sugerencias agrupadas para el docente (sus cursos) o el admin (todos)
create or replace function public.summer_suggestion_groups(p_period_id uuid)
returns table (course_id uuid, course_code text, course_name text,
               proposed_day smallint, proposed_start time, proposed_end time,
               status text, supporters int, comments text[], teacher_reply text, students_in_course int)
language sql stable security definer set search_path = ''
as $$
  select g.course_id, c.code, c.name, g.proposed_day, g.proposed_start, g.proposed_end, g.status,
         count(*)::int,
         array_remove(array_agg(g.comment order by g.created_at), null),
         max(g.teacher_reply),
         coalesce((select interested from public.summer_demand_counts d
                   where d.period_id = p_period_id and d.course_id = g.course_id), 0)
  from public.summer_suggestions g
  join public.courses c on c.id = g.course_id
  where g.period_id = p_period_id
    and (public.is_admin() or exists (select 1 from public.sections s
          where s.period_id = p_period_id and s.course_id = g.course_id and s.teacher_id = auth.uid()))
  group by g.course_id, c.code, c.name, g.proposed_day, g.proposed_start, g.proposed_end, g.status
  order by c.code, (g.status = 'pendiente') desc, count(*) desc
$$;

create or replace function public.resolve_summer_suggestions(
  p_period_id uuid, p_course_id uuid, p_day smallint, p_start time, p_end time,
  p_accept boolean, p_reply text default null)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_code text;
begin
  if not public.is_admin() and not exists (select 1 from public.sections
       where period_id = p_period_id and course_id = p_course_id and teacher_id = auth.uid()) then
    raise exception 'Solo el docente del curso puede responder';
  end if;
  if (select state::text from public.academic_periods where id = p_period_id) <> 'sugerencias' then
    raise exception 'La etapa de sugerencias ya terminó';
  end if;

  with u as (
    update public.summer_suggestions
       set status = case when p_accept then 'aceptada' else 'rechazada' end,
           teacher_reply = nullif(trim(coalesce(p_reply, '')), ''),
           resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
     where period_id = p_period_id and course_id = p_course_id and status = 'pendiente'
       and proposed_day is not distinct from p_day
       and proposed_start is not distinct from p_start
       and proposed_end is not distinct from p_end
    returning student_id)
  select array_agg(student_id) into v_ids from u;

  select code into v_code from public.courses where id = p_course_id;
  perform public.notify(v_ids, 'sondeo',
    case when p_accept then 'El docente aceptó tu sugerencia para ' || v_code
         else 'El docente no aceptó tu sugerencia para ' || v_code end,
    nullif(trim(coalesce(p_reply, '')), ''), '/verano');
  return coalesce(array_length(v_ids, 1), 0);
end $$;

-- ---------- Confirmación final del alumno: se queda o se va ----------
create or replace function public.confirm_summer_courses(p_period_id uuid, p_keep uuid[])
returns int language plpgsql security definer set search_path = ''
as $$
declare
  per public.academic_periods;
  v_survey uuid;
  n int;
begin
  select * into per from public.academic_periods where id = p_period_id;
  if per.state::text <> 'confirmacion_final'
     or (per.confirmation_closes_at is not null and now() >= per.confirmation_closes_at) then
    raise exception 'La confirmación final está cerrada';
  end if;
  select id into v_survey from public.summer_surveys where period_id = p_period_id and student_id = auth.uid();
  if v_survey is null then raise exception 'No participaste en el sondeo de este verano'; end if;

  update public.summer_selections
     set withdrawn_at = case when course_id = any (coalesce(p_keep, '{}')) then null
                             else coalesce(withdrawn_at, now()) end
   where survey_id = v_survey;
  update public.summer_surveys set final_confirmed_at = now(), updated_at = now() where id = v_survey;
  select count(*) into n from public.summer_selections where survey_id = v_survey and withdrawn_at is null;
  return n;
end $$;

-- ---------- Etapas: avisos y recuento final ----------
create or replace function public.set_period_state(
  p_period_id uuid, p_state public.period_state, p_comment text default null)
returns public.academic_periods language plpgsql security definer set search_path = ''
as $$
declare
  v    public.academic_periods;
  prev text;
  r    record;
  participants uuid[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;

  select state::text into prev from public.academic_periods where id = p_period_id;
  update public.academic_periods set state = p_state where id = p_period_id returning * into v;
  if not found then raise exception 'Periodo no encontrado'; end if;

  update public.period_state_history set comment = p_comment
   where id = (select max(id) from public.period_state_history where period_id = p_period_id);

  participants := array(select student_id from public.summer_surveys where period_id = p_period_id);

  -- Verano: recuento final al cerrar la confirmación
  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev = 'confirmacion_final' then
    for r in
      select scs.course_id, c.code, coalesce(d.interested, 0) as n,
             coalesce(scs.min_interested, v.default_min_interested) as m
      from public.summer_course_settings scs
      join public.courses c on c.id = scs.course_id
      left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
      where scs.period_id = p_period_id and scs.status = 'confirmado'
    loop
      if r.n < r.m then
        update public.summer_course_settings
           set status = 'descartado', sections_opened = null, updated_at = now(),
               note = format('No alcanzó el mínimo tras la confirmación final (%s de %s)', r.n, r.m)
         where period_id = p_period_id and course_id = r.course_id;
        update public.sections set is_open = false where period_id = p_period_id and course_id = r.course_id;
        perform public.notify(
          array(select teacher_id from public.sections where period_id = p_period_id and course_id = r.course_id)
          || array(select sv.student_id from public.summer_selections se
                   join public.summer_surveys sv on sv.id = se.survey_id
                   where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
          'sondeo', r.code || ' no se abrirá este verano',
          format('Tras la confirmación final quedaron %s de %s alumnos necesarios.', r.n, r.m), '/verano');
      else
        perform public.notify(
          array(select teacher_id from public.sections where period_id = p_period_id and course_id = r.course_id and is_open),
          'propuesta', r.code || ' se abre: ya puedes enviar tu horario a aprobación',
          format('Quedaron %s alumnos tras la confirmación final.', r.n), '/docente/horario');
      end if;
    end loop;
  end if;

  if p_state::text in ('sugerencias', 'confirmacion_final') then
    perform public.notify(participants, 'sondeo',
      v.name || ': ' || case p_state::text when 'sugerencias' then 'etapa de sugerencias' else 'confirmación final' end,
      case p_state::text
        when 'sugerencias' then 'Ya puedes ver el horario propuesto de tus cursos y enviar sugerencias.' ||
             coalesce(' Cierra el ' || to_char(v.suggestions_close_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')
        else 'Revisa cómo quedó el horario y confirma si te quedas o te retiras de cada curso.' ||
             coalesce(' Cierra el ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')
      end, '/verano');
    if p_state::text = 'sugerencias' then
      perform public.notify(
        array(select distinct teacher_id from public.sections where period_id = p_period_id and is_open),
        'propuesta', 'Empezó la etapa de sugerencias de verano',
        'Los alumnos ya ven tu horario compartido y pueden sugerir cambios. Respóndelas en «Sugerencias».',
        '/docente/solicitudes');
    end if;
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

-- ---------- Permisos ----------
revoke execute on function public.summer_same_cycle(uuid, uuid)             from public, anon, authenticated;
revoke execute on function public.summer_other_slots(uuid, uuid)            from public, anon, authenticated;
revoke execute on function public.summer_check_internal(uuid)               from public, anon, authenticated;
revoke execute on function public.summer_guard_submit()                     from public, anon, authenticated;
revoke execute on function public.summer_check_proposal(uuid)               from public, anon;
revoke execute on function public.share_summer_proposal(uuid)               from public, anon;
revoke execute on function public.my_summer_plan(uuid)                      from public, anon;
revoke execute on function public.submit_summer_suggestion(uuid, uuid, smallint, time, time, text) from public, anon;
revoke execute on function public.delete_summer_suggestion(uuid, uuid)      from public, anon;
revoke execute on function public.summer_suggestion_groups(uuid)            from public, anon;
revoke execute on function public.resolve_summer_suggestions(uuid, uuid, smallint, time, time, boolean, text) from public, anon;
revoke execute on function public.confirm_summer_courses(uuid, uuid[])      from public, anon;
grant execute on function public.summer_check_proposal(uuid)               to authenticated;
grant execute on function public.share_summer_proposal(uuid)               to authenticated;
grant execute on function public.my_summer_plan(uuid)                      to authenticated;
grant execute on function public.submit_summer_suggestion(uuid, uuid, smallint, time, time, text) to authenticated;
grant execute on function public.delete_summer_suggestion(uuid, uuid)      to authenticated;
grant execute on function public.summer_suggestion_groups(uuid)            to authenticated;
grant execute on function public.resolve_summer_suggestions(uuid, uuid, smallint, time, time, boolean, text) to authenticated;
grant execute on function public.confirm_summer_courses(uuid, uuid[])      to authenticated;
