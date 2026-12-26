-- La secretaría arma los horarios (Helfer, 26 dic). Ya no hay usuario docente: el docente le envía su
-- disponibilidad a la secretaría y ella arma el horario, comparte, envía y responde los pedidos de cambio.
--  * El horario se identifica por el nombre del docente (docentes.full_name), no por una cuenta.
--  * teacher_availability: horas que puede el docente, anotadas por la secretaría. Solo orientan.
--  * El horario guía de verano no se publica si falta el horario final de algún curso.

-- ---------- Quién arma horarios ----------
create or replace function public.can_schedule() returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(public.my_role()::text in ('admin', 'secretary'), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path to '' as $$ select public.can_schedule() $$;

create or replace function public.secretary_ids() returns uuid[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(id), '{}') from public.profiles where role::text = 'secretary' and is_active
$$;

-- ---------- Horarios por nombre del docente ----------
alter table public.schedule_proposals
  add column teacher_name text references public.docentes (full_name) on update cascade;
update public.schedule_proposals p set teacher_name = coalesce(
  (select min(s.teacher_name) from public.proposal_slots ps join public.sections s on s.id = ps.section_id where ps.proposal_id = p.id),
  (select min(d.full_name) from public.docentes d where d.profile_id = p.teacher_id));
delete from public.schedule_proposals where teacher_name is null;   -- borradores vacíos de una cuenta sin docente
alter table public.schedule_proposals alter column teacher_name set not null;
alter table public.schedule_proposals alter column teacher_id drop not null;   -- ya no se usa; queda en los anteriores
create index schedule_proposals_docente_idx on public.schedule_proposals (period_id, teacher_name);
-- Un solo borrador por docente y periodo, aunque dos personas lo abran a la vez
create unique index schedule_proposals_un_borrador on public.schedule_proposals (period_id, teacher_name) where status = 'borrador';

-- Bloque que dicta otro docente (p. ej. la práctica): se conserva al enviar el horario
alter table public.proposal_slots
  add column teacher_name text references public.docentes (full_name) on update cascade;
create index proposal_slots_docente_idx on public.proposal_slots (teacher_name) where teacher_name is not null;

-- Se escriben solo con las funciones de abajo
drop policy proposals_teacher_insert on public.schedule_proposals;
drop policy proposals_teacher_update on public.schedule_proposals;
drop policy proposals_teacher_delete on public.schedule_proposals;
drop policy proposal_slots_write_insert on public.proposal_slots;
drop policy proposal_slots_write_update on public.proposal_slots;
drop policy proposal_slots_write_delete on public.proposal_slots;

create or replace function public.can_see_proposal(p public.schedule_proposals) returns boolean
language sql stable security definer set search_path to '' as $$ select public.can_schedule() $$;

alter policy change_requests_read on public.change_requests
  using (student_id = (select auth.uid()) or (select public.can_schedule()));

-- ---------- Disponibilidad del docente ----------
create table public.teacher_availability (
  period_id    uuid not null references public.academic_periods (id) on delete cascade,
  teacher_name text not null references public.docentes (full_name) on update cascade,
  slots        jsonb not null default '[]',      -- [{day_of_week, start_time, end_time}]
  note         text,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (id) on delete set null,
  primary key (period_id, teacher_name)
);
create index teacher_availability_docente_idx on public.teacher_availability (teacher_name);
create index teacher_availability_updated_by_idx on public.teacher_availability (updated_by);
alter table public.teacher_availability enable row level security;
create policy teacher_availability_read on public.teacher_availability for select to authenticated
  using ((select public.can_schedule()));
revoke all on public.teacher_availability from anon;
revoke insert, update, delete, truncate, references, trigger on public.teacher_availability from authenticated;
grant select on public.teacher_availability to authenticated;
create trigger teacher_availability_audit after insert or update or delete on public.teacher_availability
  for each row execute function public.audit_row();

create or replace function public.save_teacher_availability(p_period_id uuid, p_teacher_name text, p_slots jsonb, p_note text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare v_slots jsonb;
begin
  if not public.can_schedule() then raise exception 'Solo la secretaría anota la disponibilidad'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x
             where (x ->> 'day_of_week')::int not between 1 and 7
                or (x ->> 'start_time')::time >= (x ->> 'end_time')::time) then
    raise exception 'La hora de fin debe ser mayor que la de inicio';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('day_of_week', d, 'start_time', to_char(a, 'HH24:MI'), 'end_time', to_char(b, 'HH24:MI'))
                            order by d, a, b), '[]'::jsonb) into v_slots
  from (select distinct (x ->> 'day_of_week')::int d, (x ->> 'start_time')::time a, (x ->> 'end_time')::time b
        from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x) t;
  insert into public.teacher_availability (period_id, teacher_name, slots, note, updated_by)
  values (p_period_id, p_teacher_name, v_slots, nullif(trim(p_note), ''), auth.uid())
  on conflict (period_id, teacher_name) do update
    set slots = excluded.slots, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- ---------- Abrir y editar un horario ----------
drop function public.create_proposal_draft(uuid);
drop function public.teacher_draft(uuid, uuid);

-- Borrador del docente; si no hay, se crea con el horario vigente de sus secciones
create or replace function public.schedule_draft(p_period_id uuid, p_teacher_name text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_last public.schedule_proposals;
begin
  select id into v_id from public.schedule_proposals
   where period_id = p_period_id and teacher_name = p_teacher_name and status = 'borrador';
  if v_id is not null then return v_id; end if;

  select * into v_last from public.schedule_proposals
   where period_id = p_period_id and teacher_name = p_teacher_name
   order by version desc, created_at desc limit 1;
  if found and v_last.status = 'aprobada' then
    raise exception 'El horario final de este docente ya se envió. Si necesitas cambiarlo, pide al administrador que lo devuelva.';
  end if;

  insert into public.schedule_proposals (period_id, teacher_name, status, version)
  values (p_period_id, p_teacher_name, 'borrador', coalesce(v_last.version, 0) + 1)
  returning id into v_id;

  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name)
  select v_id, ss.section_id, ss.day_of_week, ss.start_time, ss.end_time, ss.classroom_id, ss.category, ss.teacher_name
  from public.section_slots ss join public.sections s on s.id = ss.section_id
  where s.period_id = p_period_id and s.teacher_name = p_teacher_name;
  return v_id;
end $$;

-- El horario que se muestra en el panel: el borrador en curso o el ya enviado
create or replace function public.open_schedule(p_period_id uuid, p_teacher_name text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_last public.schedule_proposals;
begin
  if not public.can_schedule() then raise exception 'Solo la secretaría arma los horarios'; end if;
  select * into v_last from public.schedule_proposals
   where period_id = p_period_id and teacher_name = p_teacher_name
   order by version desc, created_at desc limit 1;
  if found and v_last.status in ('borrador', 'aprobada') then return v_last.id; end if;
  if not exists (select 1 from public.sections where period_id = p_period_id and teacher_name = p_teacher_name and is_open) then
    raise exception 'Este docente no tiene cursos abiertos en el periodo';
  end if;
  return public.schedule_draft(p_period_id, p_teacher_name);
end $$;

create or replace function public.replace_proposal_slots(p_proposal_id uuid, p_slots jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.can_schedule() then raise exception 'Solo la secretaría arma los horarios'; end if;
  if not exists (select 1 from public.schedule_proposals
                 where id = p_proposal_id and status = 'borrador') then
    raise exception 'Solo se edita un horario en borrador';
  end if;
  if exists (select 1 from public.schedule_proposals p
             join public.academic_periods ap on ap.id = p.period_id
             where p.id = p_proposal_id and p.shared_at is not null and ap.type = 'verano'
               and ap.state::text in ('confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')
               and not exists (select 1 from public.sections s
                               where s.period_id = p.period_id and s.teacher_name = p.teacher_name and s.is_open
                                 and not exists (select 1 from public.proposal_slots ps
                                                 where ps.proposal_id = p.id and ps.section_id = s.id))) then
    raise exception 'Los alumnos ya ven este horario. Si necesitas cambiarlo, pide al administrador que lo devuelva.';
  end if;
  -- Solo secciones de este docente; las que ya estaban (curso reasignado después) se pueden conservar o quitar
  if exists (select 1
             from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x
             where not exists (select 1 from public.sections s
                               join public.schedule_proposals p on p.id = p_proposal_id
                               where s.id = (x ->> 'section_id')::uuid
                                 and s.period_id = p.period_id and s.teacher_name = p.teacher_name)
               and not exists (select 1 from public.proposal_slots ps
                               where ps.proposal_id = p_proposal_id
                                 and ps.section_id = (x ->> 'section_id')::uuid)) then
    raise exception 'Solo se pone horario a los cursos de este docente';
  end if;
  delete from public.proposal_slots where proposal_id = p_proposal_id;
  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name)
  select p_proposal_id, (x ->> 'section_id')::uuid, (x ->> 'day_of_week')::smallint,
         (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'classroom_id', '')::uuid, (x ->> 'category')::public.slot_category,
         nullif(x ->> 'teacher_name', '')
  from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x;
  update public.schedule_proposals set updated_at = now(), shared_at = null where id = p_proposal_id;
end $function$;

create or replace function public.share_summer_proposal(p_proposal_id uuid)
 RETURNS schedule_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v   public.schedule_proposals;
  per public.academic_periods;
  bad text;
begin
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  if not public.can_schedule() then raise exception 'Solo la secretaría comparte los horarios'; end if;
  if v.status <> 'borrador' then raise exception 'Solo se comparte un borrador'; end if;
  select * into per from public.academic_periods where id = v.period_id;
  if per.type <> 'verano' then raise exception 'Compartir con alumnos es solo del verano'; end if;
  if per.state::text not in ('cursos_en_evaluacion', 'confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados') then
    raise exception 'Ahora no se puede compartir el horario (etapa: %)', replace(per.state::text, '_', ' ');
  end if;

  if not exists (select 1 from public.sections s where s.period_id = v.period_id and s.teacher_name = v.teacher_name and s.is_open) then
    raise exception 'Ninguno de los cursos de este docente se abre este verano: no hay horario que compartir';
  end if;

  select string_agg(distinct public.pretty_course_name(c.name), ', ') into bad
  from public.sections s join public.courses c on c.id = s.course_id
  where s.period_id = v.period_id and s.teacher_name = v.teacher_name and s.is_open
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
end $function$;

create or replace function public.transition_proposal(p_proposal_id uuid, p_action text, p_comment text DEFAULT NULL::text)
 RETURNS schedule_proposals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v    public.schedule_proposals;
  r    public.user_role := public.my_role();
  prev public.proposal_status;
  nxt  public.proposal_status;
  c    record;
  s    record;
  v_old jsonb;
  v_new text;
  v_days text[] := array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
begin
  if r is null then raise exception 'Tu cuenta no está activa'; end if;
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  prev := v.status;

  if p_action = 'enviar' then
    if not public.can_schedule() then raise exception 'Solo la secretaría envía los horarios'; end if;
    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;
    if (select type from public.academic_periods where id = v.period_id) = 'verano' then
      if not exists (select 1 from public.sections x where x.period_id = v.period_id and x.teacher_name = v.teacher_name and x.is_open) then
        raise exception 'Ninguno de los cursos de este docente se abre este verano: no hay horario que enviar';
      end if;
      select string_agg(distinct public.pretty_course_name(k.name), ', ') into v_new
      from public.sections x join public.courses k on k.id = x.course_id
      where x.period_id = v.period_id and x.teacher_name = v.teacher_name and x.is_open
        and not exists (select 1 from public.proposal_slots ps where ps.proposal_id = v.id and ps.section_id = x.id);
      if v_new is not null then raise exception 'Falta poner el horario de: %', v_new; end if;
    end if;
    -- Enviar reemplaza el horario de cada sección: solo puede tocar las de este docente
    select string_agg(distinct public.course_label(x.id), ', ') into v_new
    from public.proposal_slots ps join public.sections x on x.id = ps.section_id
    where ps.proposal_id = v.id
      and (x.teacher_name is distinct from v.teacher_name or x.period_id <> v.period_id);
    if v_new is not null then
      raise exception 'Estos cursos no están asignados a este docente: %. Quita sus bloques antes de enviar.', v_new;
    end if;
    if exists (select 1 from public.check_proposal(p_proposal_id) where conflict_type = 'aula_ocupada') then
      raise exception 'El horario tiene cruces de aula. Revísalos antes de enviarlo';
    end if;
    select * into c from public.proposal_cycle_clashes(p_proposal_id) limit 1;
    if found then
      raise exception 'El horario choca con % · % (% %–%), del mismo %.º ciclo. Mueve el bloque antes de enviarlo.',
        c.course_code, c.section_code, v_days[c.day_of_week],
        to_char(c.start_time, 'HH24:MI'), to_char(c.end_time, 'HH24:MI'), c.cycle;
    end if;
    nxt := 'aprobada';
  elsif p_action = 'devolver' then
    if r <> 'admin' then raise exception 'Solo el administrador puede devolver un horario enviado'; end if;
    if prev <> 'aprobada' then raise exception 'Solo se devuelve un horario enviado'; end if;
    nxt := 'borrador';
  else
    raise exception 'Acción no válida: %', p_action;
  end if;

  update public.schedule_proposals
     set status = nxt, updated_at = now(),
         submitted_at = case when p_action = 'enviar' then now() else submitted_at end,
         resolved_at  = case when nxt in ('aprobada', 'rechazada') then now() end
   where id = p_proposal_id returning * into v;

  insert into public.approval_log (proposal_id, actor_id, actor_role, action, from_status, to_status, comment)
  values (p_proposal_id, auth.uid(), r, p_action, prev, nxt, p_comment);

  if nxt = 'aprobada' then
    -- Horario de cada sección antes del envío, para avisar solo si de verdad cambió
    select jsonb_object_agg(x.section_id, public.section_schedule_text(x.section_id)) into v_old
      from (select distinct section_id from public.proposal_slots where proposal_id = p_proposal_id) x;

    delete from public.section_slots
     where section_id in (select distinct section_id from public.proposal_slots where proposal_id = p_proposal_id);
    insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name)
    select section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name
    from public.proposal_slots where proposal_id = p_proposal_id;

    perform public.close_pending_requests(p_proposal_id);

    for s in select distinct section_id from public.proposal_slots where proposal_id = p_proposal_id loop
      v_new := public.section_schedule_text(s.section_id);
      if v_new is distinct from (v_old ->> s.section_id::text) then
        perform public.notify(
          array(select distinct sv.student_id from public.saved_schedule_sections sss
                join public.saved_schedules sv on sv.id = sss.saved_schedule_id
                where sss.section_id = s.section_id),
          'horario', 'Cambió el horario de ' || public.course_label(s.section_id),
          'Antes: ' || coalesce(v_old ->> s.section_id::text, 'sin horario') || '. Ahora: ' || v_new || '.'
            || coalesce(' ' || nullif(trim(p_comment), ''), ''),
          '/regular/horarios');
      end if;
    end loop;
  else
    perform public.notify(public.secretary_ids(), 'propuesta',
      case nxt when 'borrador' then 'El administrador devolvió el horario de ' || v.teacher_name
               else 'El administrador rechazó el horario de ' || v.teacher_name end,
      p_comment, '/secretaria/horarios');
  end if;
  return v;
end $function$;

create or replace function public.return_summer_schedule(p_proposal_id uuid, p_comment text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.schedule_proposals;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede devolver un horario'; end if;
  if coalesce(trim(p_comment), '') = '' then raise exception 'Indica qué debe corregir la secretaría'; end if;
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found or v.status <> 'borrador' or v.shared_at is null then
    raise exception 'Solo se devuelve un horario que los alumnos ya ven';
  end if;
  update public.schedule_proposals
     set shared_at = null, returned_at = now(), updated_at = now() where id = v.id;
  insert into public.approval_log (proposal_id, actor_id, actor_role, action, from_status, to_status, comment)
  values (v.id, auth.uid(), public.my_role(), 'devolver', 'borrador', 'borrador', p_comment);
  perform public.notify(public.secretary_ids(), 'propuesta', 'El administrador devolvió el horario de ' || v.teacher_name,
    p_comment, '/secretaria/horarios');
end $function$;

create or replace function public.check_proposal(p_proposal_id uuid)
 RETURNS TABLE(proposal_slot_id uuid, conflict_type text, course_code text, section_code text, day_of_week smallint, start_time time without time zone, end_time time without time zone, classroom_name text, teacher_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select ps.id, x.conflict_type, x.course_code, x.section_code, x.day_of_week, x.start_time, x.end_time,
         x.classroom_name, x.teacher_name
  from public.schedule_proposals p
  join public.proposal_slots ps on ps.proposal_id = p.id
  join public.sections s on s.id = ps.section_id
  cross join lateral public.slot_conflicts(
    p.period_id, ps.day_of_week, ps.start_time, ps.end_time, ps.classroom_id,
    null, coalesce(ps.teacher_name, s.teacher_name),
    array(select distinct section_id from public.proposal_slots where proposal_id = p.id)) x
  where p.id = p_proposal_id and public.can_see_proposal(p)
  union all
  select a.id, case when a.classroom_id = b.classroom_id then 'aula_ocupada' else 'docente_ocupado' end,
         c.code, s.code, b.day_of_week, b.start_time, b.end_time, cr.name, null
  from public.proposal_slots a
  join public.proposal_slots b on b.proposal_id = a.proposal_id and b.id <> a.id
       and b.day_of_week = a.day_of_week
       and public.timerange(a.start_time, a.end_time) && public.timerange(b.start_time, b.end_time)
       and (a.classroom_id = b.classroom_id or a.teacher_name is not distinct from b.teacher_name)
  join public.sections s on s.id = b.section_id
  join public.courses c on c.id = s.course_id
  left join public.classrooms cr on cr.id = b.classroom_id
  join public.schedule_proposals p on p.id = a.proposal_id
  where a.proposal_id = p_proposal_id and public.can_see_proposal(p)
  union all
  select y.proposal_slot_id, 'mismo_ciclo', y.course_code, y.section_code, y.day_of_week, y.start_time, y.end_time, null, null
  from public.schedule_proposals p
  cross join lateral public.proposal_cycle_clashes(p.id) y
  where p.id = p_proposal_id and public.can_see_proposal(p)
$function$;

-- ---------- Avisos y estado de cada sección ----------
create or replace function public.section_is_final(p_section_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((
    select sp.status = 'aprobada'
      from public.sections s
      join public.schedule_proposals sp on sp.period_id = s.period_id and sp.teacher_name = s.teacher_name
     where s.id = p_section_id
     order by sp.version desc, sp.created_at desc
     limit 1), false)
$function$;

create or replace function public.summer_section_status(p_section_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when exists (select 1 from public.proposal_slots ps
                 where ps.proposal_id = l.id and ps.section_id = s.id)
         and (l.status = 'aprobada' or l.shared_at is not null) then 'publicado'
    when l.returned_at is not null then 'en_revision'
    else 'no_disponible' end
  from public.sections s
  left join lateral (
    select p.* from public.schedule_proposals p
    where p.period_id = s.period_id and p.teacher_name = s.teacher_name and p.status <> 'rechazada'
    order by p.version desc limit 1) l on true
  where s.id = p_section_id
$function$;

drop function public.summer_other_slots(uuid, uuid);
create or replace function public.summer_other_slots(p_period_id uuid, p_exclude_teacher text)
 RETURNS TABLE(section_id uuid, course_id uuid, teacher_name text, day_of_week smallint, start_time time without time zone, end_time time without time zone, committed boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with latest as (
    select distinct on (p.teacher_name) p.*
    from public.schedule_proposals p
    where p.period_id = p_period_id and p.status <> 'rechazada'
      and p.teacher_name is distinct from p_exclude_teacher
    order by p.teacher_name, p.version desc
  )
  select ps.section_id, s.course_id, s.teacher_name,
         ps.day_of_week, ps.start_time, ps.end_time,
         (l.status <> 'borrador' or l.shared_at is not null)
  from latest l
  join public.proposal_slots ps on ps.proposal_id = l.id
  join public.sections s on s.id = ps.section_id and s.is_open
  union all
  select s.id, s.course_id, s.teacher_name,
         ss.day_of_week, ss.start_time, ss.end_time, true
  from public.sections s
  join public.section_slots ss on ss.section_id = s.id
  where s.period_id = p_period_id and s.is_open
    and s.teacher_name is distinct from p_exclude_teacher
    and not exists (select 1 from latest l join public.proposal_slots ps on ps.proposal_id = l.id
                    where ps.section_id = s.id)
$function$;

create or replace function public.summer_room_clashes(p_proposal_id uuid)
 RETURNS TABLE(severity text, my_course text, other_course text, day_of_week smallint, start_time time without time zone, end_time time without time zone, message text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with p as (
    select * from public.schedule_proposals where id = p_proposal_id
  ),
  -- el horario más reciente de cada uno de los otros docentes
  latest as (
    select distinct on (o.teacher_name) o.*
    from public.schedule_proposals o join p on o.period_id = p.period_id
    where o.status <> 'rechazada' and o.teacher_name <> p.teacher_name
    order by o.teacher_name, o.version desc
  )
  select distinct
    case when l.status <> 'borrador' or l.shared_at is not null then 'regla' else 'regla_borrador' end,
    cm.code, co.code, m.day_of_week, greatest(m.start_time, o.start_time), least(m.end_time, o.end_time),
    case when l.status <> 'borrador' or l.shared_at is not null
      then format('El aula %s ya está ocupada a esa hora por %s (%s). Elige otra aula u otra hora.',
                  cr.name, public.pretty_course_name(co.name), so.teacher_name)
      else format('El aula %s también está puesta a esa hora para %s (%s), en un horario que todavía no se comparte.',
                  cr.name, public.pretty_course_name(co.name), so.teacher_name) end
  from p
  join public.proposal_slots m on m.proposal_id = p.id
  join public.sections sm on sm.id = m.section_id and sm.is_open
  join public.courses cm on cm.id = sm.course_id
  join latest l on true
  join public.proposal_slots o on o.proposal_id = l.id
       and o.classroom_id = m.classroom_id and o.day_of_week = m.day_of_week
       and public.timerange(o.start_time, o.end_time) && public.timerange(m.start_time, m.end_time)
  join public.sections so on so.id = o.section_id and so.is_open
  join public.courses co on co.id = so.course_id
  join public.classrooms cr on cr.id = m.classroom_id
$function$;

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
        format('%s y %s son del ciclo %s: no pueden cruzarse. El horario de %s todavía no se comparte.',
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name), cyc,
               coalesce(teacher_name, 'otro docente'))
      else
        format('%s alumno(s) eligieron %s y %s, y sus horarios se cruzan.', shared,
               public.pretty_course_name(ca.name), public.pretty_course_name(cb.name))
    end
  from scored
  join public.courses ca on ca.id = scored.a
  join public.courses cb on cb.id = scored.b
  where cyc is not null or shared > 0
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
    select o.*, c.name as course_name, public.summer_same_cycle(m.course_id, o.course_id) as cyc,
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
  ),
  latest as (
    select distinct on (o.teacher_name) o.*
    from public.schedule_proposals o join p on o.period_id = p.period_id
    where o.status <> 'rechazada' and o.teacher_name <> p.teacher_name
    order by o.teacher_name, o.version desc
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
$function$;

create or replace function public.summer_guard_submit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    raise exception 'Primero comparte el horario con los alumnos';
  end if;
  select string_agg(distinct c.code, ', ') into bad
  from public.proposal_slots ps
  join public.sections s on s.id = ps.section_id
  join public.courses c on c.id = s.course_id
  left join public.summer_course_settings scs on scs.period_id = s.period_id and scs.course_id = s.course_id
  where ps.proposal_id = new.id and (not s.is_open or coalesce(scs.status::text, '') <> 'confirmado');
  if bad is not null then raise exception 'Estos cursos no se abren: %. Quítalos del horario.', bad; end if;
  select message into bad from public.summer_check_internal(new.id) where severity = 'regla' limit 1;
  if bad is not null then raise exception '%', bad; end if;
  return new;
end $function$;

create or replace function public.my_summer_plan(p_period_id uuid)
 RETURNS TABLE(course_id uuid, course_code text, course_name text, credits smallint, withdrawn boolean, course_status text, interested integer, min_interested integer, section_code text, teacher_name text, source text, day_of_week smallint, start_time time without time zone, end_time time without time zone, category text, classroom_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with mine as (
    select se.course_id, se.withdrawn_at
    from public.summer_selections se
    join public.summer_surveys sv on sv.id = se.survey_id
    where sv.period_id = p_period_id and sv.student_id = auth.uid()
  ),
  latest as (
    select distinct on (p.teacher_name) p.*
    from public.schedule_proposals p
    where p.period_id = p_period_id and p.status <> 'rechazada'
      and (p.status <> 'borrador' or p.shared_at is not null)
    order by p.teacher_name, p.version desc
  ),
  slots as (
    -- bloques aprobados
    select s.course_id, s.code as section_code, s.teacher_name as teacher_name,
           'aprobado'::text as source, ss.day_of_week, ss.start_time, ss.end_time,
           ss.category::text, cr.name as classroom_name
    from public.sections s
    join public.section_slots ss on ss.section_id = s.id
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
    select s.course_id, s.code, s.teacher_name, 'propuesta',
           ps.day_of_week, ps.start_time, ps.end_time, ps.category::text, cr.name
    from latest l
    join public.proposal_slots ps on ps.proposal_id = l.id
    join public.sections s on s.id = ps.section_id and s.is_open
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
$function$;

-- Esta función tiene dos versiones según se haya quitado o no «curso desaprobado» (20261225210000): se cambia
-- solo la forma de reconocer al docente
do $do$
declare v text := pg_get_functiondef('public.summer_round2_options(uuid)'::regprocedure);
begin
  v := replace(v, 'distinct on (p.teacher_id)', 'distinct on (p.teacher_name)');
  v := replace(v, 'order by p.teacher_id', 'order by p.teacher_name');
  v := replace(v, 'l.teacher_id = s.teacher_id', 'l.teacher_name = s.teacher_name');
  if v like '%p.teacher_id%' or v like '%l.teacher_id%' or v not like '%l.teacher_name = s.teacher_name%' then
    raise exception 'summer_round2_options cambió: revisa esta migración';
  end if;
  execute v;
end $do$;

-- ---------- Abrir y descartar cursos: se avisa a la secretaría ----------
create or replace function public.open_summer_course(p_period_id uuid, p_course_id uuid, p_teachers jsonb, p_min integer DEFAULT NULL::integer, p_capacity integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_period public.academic_periods;
  v_cap    int;
  v_n      int;
  v_item   jsonb;
  v_i      int := 0;
  v_name   text;
  v_prev   text;
  v_new    boolean := false;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if public.summer_is_final(p_period_id) then raise exception 'El horario guía ya se publicó y es definitivo: ya no se abren ni cambian cursos'; end if;
  if p_teachers is null or jsonb_typeof(p_teachers) <> 'array' then raise exception 'Elige el docente de cada grupo'; end if;
  v_n := jsonb_array_length(p_teachers);
  if v_n < 1 or v_n > 2 then raise exception 'Se proponen 1 o 2 docentes por curso'; end if;

  v_cap := coalesce(p_capacity,
                    (select section_capacity from public.summer_course_settings
                      where period_id = p_period_id and course_id = p_course_id),
                    v_period.default_section_capacity);

  insert into public.summer_course_settings (period_id, course_id, min_interested, section_capacity,
                                             status, sections_opened, updated_by)
  values (p_period_id, p_course_id, p_min, v_cap, 'confirmado', v_n, auth.uid())
  on conflict (period_id, course_id) do update
    set min_interested = coalesce(excluded.min_interested, public.summer_course_settings.min_interested),
        section_capacity = excluded.section_capacity,
        status = 'confirmado', sections_opened = excluded.sections_opened,
        updated_by = auth.uid(), updated_at = now();

  for v_item in select * from jsonb_array_elements(p_teachers) loop
    v_i := v_i + 1;
    select d.full_name into v_name from public.docentes d where upper(d.full_name) = upper(trim(v_item ->> 'teacher_name'));
    if v_name is null then raise exception 'Elige el docente del grupo %', v_i; end if;

    select teacher_name into v_prev from public.sections
     where period_id = p_period_id and course_id = p_course_id and code = chr(64 + v_i) and is_open;
    v_new := v_new or v_name is distinct from v_prev;

    insert into public.sections (period_id, course_id, code, teacher_name, capacity, is_open)
    values (p_period_id, p_course_id, chr(64 + v_i), v_name, v_cap, true)
    on conflict (period_id, course_id, code) do update
      set teacher_id = null, teacher_name = excluded.teacher_name,
          capacity = excluded.capacity, is_open = true;
  end loop;

  update public.sections set is_open = false
   where period_id = p_period_id and course_id = p_course_id and ascii(code) > 64 + v_n;

  -- Un docente que ya no dicta la sección deja de tenerla en su borrador
  delete from public.proposal_slots ps
   using public.schedule_proposals p, public.sections s
   where p.id = ps.proposal_id and s.id = ps.section_id and p.status = 'borrador'
     and s.period_id = p_period_id and s.course_id = p_course_id
     and (not s.is_open or s.teacher_name is distinct from p.teacher_name);

  if v_new then
    perform public.notify(public.secretary_ids(), 'sistema',
      'Curso abierto: ' || (select public.pretty_course_name(name) from public.courses where id = p_course_id),
      'Docente: ' || (select string_agg(distinct s.teacher_name, ' y ') from public.sections s
                       where s.period_id = p_period_id and s.course_id = p_course_id and s.is_open) || '. Ya puedes armar su horario.',
      '/secretaria/horarios');
  end if;
end $function$;

create or replace function public.decide_summer_course(p_period_id uuid, p_course_id uuid, p_open boolean, p_sections integer DEFAULT 1, p_teacher_id uuid DEFAULT NULL::uuid, p_min integer DEFAULT NULL::integer, p_capacity integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_period public.academic_periods;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if public.summer_is_final(p_period_id) then raise exception 'El horario guía ya se publicó y es definitivo: ya no se abren ni cambian cursos'; end if;

  if not p_open then
    if not exists (select 1 from public.summer_course_settings
                   where period_id = p_period_id and course_id = p_course_id and status = 'descartado') then
      perform public.notify(
        case when exists (select 1 from public.sections where period_id = p_period_id and course_id = p_course_id and is_open)
             then public.secretary_ids() end,
        'sondeo', (select public.pretty_course_name(name) from public.courses where id = p_course_id) || ' no se abrirá este verano',
        'El administrador descartó el curso. Ya no hace falta armar su horario.', '/secretaria/horarios');
      perform public.notify(
        array(select sv.student_id from public.summer_selections se
              join public.summer_surveys sv on sv.id = se.survey_id
              where sv.period_id = p_period_id and se.course_id = p_course_id and se.withdrawn_at is null),
        'sondeo', (select public.pretty_course_name(name) from public.courses where id = p_course_id) || ' no se abrirá este verano',
        case when v_period.state::text in ('sondeo_abierto', 'confirmacion_final') then 'Ya no está en la lista. Puedes elegir otro curso.'
             when v_period.state::text in ('sondeo_cerrado', 'cursos_en_evaluacion') then 'Podrás elegir otro curso en el sondeo 2.'
             else 'Revisa en «Ciclo de verano» si puedes pasar a otro curso.' end, '/verano');
    end if;
    -- Fuera del horario del docente: si no, no podría enviar el de sus otros cursos
    delete from public.proposal_slots ps
     using public.schedule_proposals p, public.sections s
     where p.id = ps.proposal_id and p.status = 'borrador' and p.period_id = p_period_id
       and s.id = ps.section_id and s.course_id = p_course_id;
    insert into public.summer_course_settings (period_id, course_id, status, sections_opened, updated_by)
    values (p_period_id, p_course_id, 'descartado', null, auth.uid())
    on conflict (period_id, course_id) do update
      set status = 'descartado', sections_opened = null, updated_by = auth.uid(), updated_at = now();
    update public.sections set is_open = false where period_id = p_period_id and course_id = p_course_id;
    -- Después de la decisión final, sus alumnos entran al plazo para cambiar de curso
    if v_period.state::text = 'cursos_confirmados' then
      update public.summer_course_settings set dropped_at = coalesce(dropped_at, now())
       where period_id = p_period_id and course_id = p_course_id;
    end if;
    return;
  end if;

  raise exception 'Un curso se abre con open_summer_course';
end $function$;

create or replace function public.set_period_state(p_period_id uuid, p_state period_state, p_comment text DEFAULT NULL::text)
 RETURNS academic_periods
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Con la fecha ya vencida se cerraría otra vez al minuto
  if v.type = 'verano' and prev is distinct from p_state::text
     and ((p_state::text = 'sondeo_abierto' and v.survey_closes_at <= now())
       or (p_state::text = 'confirmacion_final' and v.confirmation_closes_at <= now())) then
    raise exception 'La fecha de cierre de ese sondeo ya pasó. Cámbiala o bórrala antes de abrirlo.';
  end if;

  -- Cierre del sondeo 2: si algún curso no llega y otro sí, sus alumnos necesitan un plazo para cambiar
  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev in ('confirmacion_final', 'sondeo_2_cerrado') then
    -- El sondeo 2 puede empezar sin horarios, pero no terminar: nadie debe quedar inscrito a ciegas
    select string_agg(distinct format('%s (%s)', public.pretty_course_name(c.name),
                             coalesce(s.teacher_name, pr.full_name, 'sin docente')), ', ')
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
      raise exception 'Falta que la secretaría comparta el horario de: %', missing;
    end if;

    select string_agg(public.pretty_course_name(c.name), ', ' order by c.name)
             filter (where d.interested > 0
                       and (scs.status is distinct from 'confirmado'
                            or not exists (select 1 from public.sections s where s.period_id = p_period_id and s.course_id = c.id and s.is_open)
                            or d.interested < coalesce(scs.min_interested, v.default_min_interested)))
      into missing
    from public.courses c
    left join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = c.id
    left join public.summer_demand_counts d on d.period_id = p_period_id and d.course_id = c.id
    where scs.status = 'confirmado' or d.interested > 0
    having bool_or(scs.status = 'confirmado'
                   and exists (select 1 from public.sections s where s.period_id = p_period_id and s.course_id = c.id and s.is_open)
                   and coalesce(d.interested, 0) >= coalesce(scs.min_interested, v.default_min_interested));
    if missing is not null and (v.change_closes_at is null or v.change_closes_at <= now()) then
      raise exception 'Estos cursos no se abrirían: %. Antes pon la fecha del «Plazo para cambiar de curso», para que esos alumnos puedan pasar a otro.', missing;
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

  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev in ('confirmacion_final', 'sondeo_2_cerrado') then
    for r in
      select c.id as course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
             coalesce(scs.min_interested, v.default_min_interested) as m,
             scs.status is not distinct from 'confirmado'
               and exists (select 1 from public.sections s where s.period_id = p_period_id and s.course_id = c.id and s.is_open) as opened
      from public.courses c
      left join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = c.id
      left join public.summer_demand_counts d on d.period_id = p_period_id and d.course_id = c.id
      where scs.status = 'confirmado' or d.interested > 0
    loop
      if not r.opened then
        -- Nadie lo abrió: no se abre aunque tenga votos, y sus alumnos pueden pasar a otro
        insert into public.summer_course_settings (period_id, course_id, status, dropped_at, note)
        values (p_period_id, r.course_id, 'descartado', now(), format('No se abrió durante el sondeo 2 (%s alumnos)', r.n))
        on conflict (period_id, course_id) do update
          set status = 'descartado', dropped_at = now(), updated_at = now(), note = excluded.note;
        perform public.notify(
          array(select sv.student_id from public.summer_selections se
                join public.summer_surveys sv on sv.id = se.survey_id
                where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
          'sondeo', r.name || ' no se abrirá este verano',
          'La facultad no abrió este curso.' || coalesce(v_change, ''), '/verano');
      elsif r.n < r.m then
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
          public.secretary_ids(),
          'sondeo', r.name || ' no se abrirá este verano',
          format('En el sondeo 2 quedaron %s de %s alumnos necesarios.', r.n, r.m), '/secretaria/horarios');
        perform public.notify(
          array(select sv.student_id from public.summer_selections se
                join public.summer_surveys sv on sv.id = se.survey_id
                where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
          'sondeo', r.name || ' no se abrirá este verano',
          format('En el sondeo 2 quedaron %s de %s alumnos necesarios.', r.n, r.m) || coalesce(v_change, ''), '/verano');
      else
        perform public.notify(
          public.secretary_ids(),
          'propuesta', r.name || ' se abre: ya puedes enviar su horario final',
          format('Quedaron %s alumnos en el sondeo 2.', r.n), '/secretaria/horarios');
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
  elsif p_state::text in ('sondeo_abierto', 'sondeo_cerrado', 'sondeo_2_cerrado', 'cursos_confirmados', 'horario_publicado') then
    perform public.notify(
      case when v.type = 'verano' and p_state::text in ('sondeo_2_cerrado', 'cursos_confirmados', 'horario_publicado')
           then participants
           else array(select id from public.profiles where role = 'student' and is_active) end,
      case when v.type = 'verano' then 'sondeo' else 'horario' end,
      v.name || ': ' || replace(p_state::text, '_', ' '),
      case p_state::text
        when 'sondeo_abierto' then 'Ya puedes elegir tus cursos.' ||
             coalesce(' Cierra el ' || to_char(v.survey_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')
        when 'sondeo_cerrado' then 'El sondeo cerró. Ya no se aceptan cambios.'
        when 'sondeo_2_cerrado' then 'El sondeo 2 cerró. Ya no se aceptan cambios; pronto sabrás qué cursos se abren.'
        when 'cursos_confirmados' then 'Revisa qué cursos se abrirán.'
        else case when v.type = 'verano' then 'Ya está tu horario guía de verano.'
                  else 'El horario oficial ya está publicado.' end end,
      case when v.type = 'verano' then '/verano' else '/horarios' end);
  end if;
  return v;
end $function$;

create or replace function public.summer_final_preview(p_period_id uuid)
 RETURNS TABLE(course_id uuid, course_name text, teachers text, interested integer, min_interested integer, outcome text, reason text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with base as (
    select c.id, public.pretty_course_name(c.name) as name, scs.status::text as status, coalesce(d.interested, 0) as n,
           coalesce(scs.min_interested, ap.default_min_interested)::int as m, se.groups, se.teachers, se.pending
    from public.academic_periods ap
    cross join public.courses c
    left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = c.id
    left join public.summer_demand_counts d on d.period_id = ap.id and d.course_id = c.id
    cross join lateral (
      select count(*) as groups,
             string_agg(distinct coalesce(s.teacher_name, pr.full_name), ', ') as teachers,
             string_agg(distinct coalesce(s.teacher_name, pr.full_name, 'sin docente'), ', ')
               filter (where public.summer_section_status(s.id) <> 'publicado') as pending
      from public.sections s left join public.profiles pr on pr.id = s.teacher_id
      where s.period_id = ap.id and s.course_id = c.id and s.is_open
    ) se
    where ap.id = p_period_id and ap.type = 'verano' and public.is_admin()
      and (scs.status in ('confirmado', 'descartado') or d.interested > 0)
  )
  select id, name, teachers, n, m, x.outcome,
         case when x.outcome = 'falta_horario' then 'Llega al mínimo, pero la secretaría todavía no comparte el horario de: ' || pending
              when x.outcome = 'se_abre' then 'Tiene docente, horario y llega al mínimo'
              when status = 'descartado' then 'Lo descartaste'
              when status is distinct from 'confirmado' or groups = 0 then 'No lo abriste: no tiene docente propuesto'
              else 'No llega al mínimo' end
  from base
  cross join lateral (
    select case when status is distinct from 'confirmado' or groups = 0 or n < m then 'no_se_abre'
                when pending is not null then 'falta_horario' else 'se_abre' end as outcome
  ) x
  order by case x.outcome when 'falta_horario' then 0 when 'se_abre' then 1 else 2 end, n desc, name
$function$;

-- ---------- Publicar: no puede faltar ningún horario final ----------
drop function public.period_pending_teachers(uuid);
create function public.period_pending_teachers(p_period_id uuid)
returns table (teacher_name text, sections integer, has_draft boolean, courses text)
language sql stable security definer set search_path to '' as $$
  select s.teacher_name, count(*)::int,
         exists (select 1 from public.schedule_proposals sp
                  where sp.period_id = p_period_id and sp.teacher_name = s.teacher_name and sp.status = 'borrador'),
         string_agg(distinct public.pretty_course_name(c.name), ', ')
    from public.sections s
    join public.courses c on c.id = s.course_id
    join public.academic_periods ap on ap.id = s.period_id
   where public.can_schedule() and s.period_id = p_period_id
     and (s.is_open or ap.type <> 'verano')
     and (not public.section_is_final(s.id)
          -- curso asignado después de enviar: el horario final no lo incluye
          or (ap.type = 'verano' and not exists (select 1 from public.section_slots ss where ss.section_id = s.id)))
   group by s.teacher_name
   order by 1
$$;

drop function public.period_unlinked_sections(uuid);   -- contaba secciones sin cuenta de docente

drop function public.publish_schedule(uuid, text, boolean);
create or replace function public.publish_schedule(p_period_id uuid, p_note text DEFAULT NULL::text)
 RETURNS schedule_versions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v       public.schedule_versions;
  per     public.academic_periods;
  missing text;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede publicar el horario'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if not found then raise exception 'Periodo no encontrado'; end if;

  if per.type = 'verano' then
    if per.state::text in ('horario_publicado', 'cerrado') then
      raise exception 'El horario guía ya se publicó y es definitivo';
    end if;
    if per.state::text <> 'cursos_confirmados' then
      raise exception 'El horario guía se publica después de la decisión final de cursos';
    end if;
    if per.change_closes_at > now() then
      raise exception 'El plazo para cambiar de curso sigue abierto hasta el %. Espera a que cierre o ciérralo antes de publicar.',
        to_char(per.change_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI');
    end if;
    select string_agg(format('%s (%s)', courses, coalesce(teacher_name, 'sin docente')), '; ') into missing
      from public.period_pending_teachers(p_period_id);
    if missing is not null then raise exception 'No se puede publicar: falta el horario final de %', missing; end if;
  end if;

  insert into public.schedule_versions (period_id, version, note, snapshot, published_by)
  values (
    p_period_id,
    coalesce((select max(version) from public.schedule_versions where period_id = p_period_id), 0) + 1,
    p_note,
    coalesce((select jsonb_agg(to_jsonb(s) order by s.course_code, s.section_code, s.day_of_week, s.start_time)
              from public.v_schedule s where s.period_id = p_period_id
                -- en verano, solo los cursos que se abren
                and (per.type <> 'verano' or exists (select 1 from public.sections x where x.id = s.section_id and x.is_open))),
             '[]'::jsonb),
    auth.uid())
  returning * into v;

  perform public.set_period_state(p_period_id, 'horario_publicado', 'Versión ' || v.version);
  return v;
end $function$;

-- ---------- Pedidos de cambio del ciclo regular: los responde la secretaría ----------
create or replace function public.resolve_change_group(p_proposal_key text, p_status change_request_status, p_comment text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r        public.change_requests;
  v_sec    public.sections;
  v_slot   uuid;
  v_od     smallint;
  v_os     time;
  v_oe     time;
  v_draft  uuid;
  v_ps     uuid;
  v_prev   record;
  v_clash  record;
  v_moved  boolean := false;
  v_n      int;
  v_students uuid[];
  v_replaced uuid[];
  v_course text;
  v_days   text[] := array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
begin
  select * into r from public.change_requests
   where proposal_key = p_proposal_key and status in ('pendiente','en_revision','en_conflicto')
   order by (slot_id is null), created_at limit 1;
  if not found then raise exception 'Esta solicitud ya fue respondida o retirada.'; end if;
  select * into v_sec from public.sections where id = r.section_id;

  if not public.can_schedule() then
    raise exception 'Solo la secretaría o el administrador responde los pedidos';
  end if;

  if p_status = 'aprobada' and r.request_type = 'mover_horario' and r.proposed_day is not null
     and v_sec.teacher_name is not null then
    v_draft := public.schedule_draft(v_sec.period_id, v_sec.teacher_name);

    -- Horario de origen del bloque: el guardado en el pedido; si falta, el bloque vigente
    v_od := r.from_day; v_os := r.from_start; v_oe := r.from_end;
    if v_od is null then
      v_slot := r.slot_id;
      if v_slot is not null then
        select day_of_week, start_time, end_time into v_od, v_os, v_oe from public.section_slots where id = v_slot;
        if not found then v_slot := null; end if;
      end if;
      if v_slot is null then
        select id, day_of_week, start_time, end_time into v_slot, v_od, v_os, v_oe
          from public.section_slots
         where section_id = r.section_id
           and (end_time - start_time) = (r.proposed_end - r.proposed_start)
         order by (day_of_week = r.proposed_day) desc, day_of_week, start_time limit 1;
      end if;
    end if;

    if v_od is not null then
      -- El bloque sigue en su horario de origen dentro del borrador
      select id into v_ps from public.proposal_slots
       where proposal_id = v_draft and section_id = r.section_id
         and day_of_week = v_od and start_time = v_os and end_time = v_oe
       limit 1;

      -- Ya se había movido por otro pedido aceptado del mismo bloque: se toma ese bloque
      if v_ps is null then
        select cr.proposed_day, cr.proposed_start, cr.proposed_end into v_prev
          from public.change_requests cr
         where cr.section_id = r.section_id and cr.status = 'aprobada'
           and cr.request_type = 'mover_horario' and cr.proposal_key <> p_proposal_key
           and cr.from_day = v_od and cr.from_start = v_os and cr.from_end = v_oe
         order by cr.resolved_at desc nulls last limit 1;
        if found then
          select id into v_ps from public.proposal_slots
           where proposal_id = v_draft and section_id = r.section_id
             and day_of_week = v_prev.proposed_day and start_time = v_prev.proposed_start
             and end_time = v_prev.proposed_end
           limit 1;
        end if;
      end if;
    end if;

    if v_ps is not null then
      select * into v_clash from public.same_cycle_clashes(
        r.section_id, r.proposed_day, r.proposed_start, r.proposed_end, v_draft, v_ps) limit 1;
      if found then
        raise exception 'No se puede aceptar: el nuevo horario choca con % · % (% %–%), que también es de %.º ciclo.',
          v_clash.course_code, v_clash.section_code, v_days[v_clash.day_of_week],
          to_char(v_clash.start_time, 'HH24:MI'), to_char(v_clash.end_time, 'HH24:MI'), v_clash.cycle;
      end if;
      update public.proposal_slots
         set day_of_week = r.proposed_day, start_time = r.proposed_start, end_time = r.proposed_end
       where id = v_ps;
      v_moved := true;

      -- Los pedidos aceptados antes para el mismo bloque quedan reemplazados
      with upd as (
        update public.change_requests cr
           set status = 'reemplazada', resolved_at = now(), resolved_by = auth.uid(),
               reviewer_comment = 'La secretaría eligió otro horario: ' || v_days[r.proposed_day] || ' '
                 || to_char(r.proposed_start, 'HH24:MI') || '–' || to_char(r.proposed_end, 'HH24:MI')
         where cr.section_id = r.section_id and cr.status = 'aprobada'
           and cr.request_type = 'mover_horario' and cr.proposal_key <> p_proposal_key
           and ((cr.from_day = v_od and cr.from_start = v_os and cr.from_end = v_oe)
                or (cr.proposed_day = v_od and cr.proposed_start = v_os and cr.proposed_end = v_oe))
        returning cr.student_id)
      select array_agg(student_id) into v_replaced from upd;

      if v_replaced is not null then
        v_course := public.course_label(v_sec.id);
        perform public.notify(v_replaced, 'solicitud', 'La secretaría eligió otro horario para ' || v_course,
          'Tu cambio aceptado fue reemplazado. El nuevo horario de la clase será '
            || v_days[r.proposed_day] || ' ' || to_char(r.proposed_start, 'HH24:MI') || '–'
            || to_char(r.proposed_end, 'HH24:MI') || '.',
          '/regular/solicitudes');
      end if;
    end if;
  end if;

  -- Solo los pedidos abiertos de este grupo (los cerrados quedan como historial)
  with upd as (
    update public.change_requests
       set status = p_status, reviewer_comment = p_comment,
           resolved_by = case when p_status in ('aprobada','rechazada') then auth.uid() end,
           resolved_at = case when p_status in ('aprobada','rechazada') then now() end
     where proposal_key = p_proposal_key and status in ('pendiente','en_revision','en_conflicto')
    returning student_id)
  select array_agg(student_id) into v_students from upd;
  v_n := coalesce(cardinality(v_students), 0);
  perform public.notify(v_students, 'solicitud',
    case p_status when 'aprobada' then 'La secretaría aceptó tu pedido de cambio en '
                  when 'rechazada' then 'La secretaría no aceptó tu pedido de cambio en '
                  else 'Tu pedido de cambio en ' end || public.course_label(v_sec.id),
    p_comment, '/regular/solicitudes');
  return jsonb_build_object('updated', v_n, 'moved', v_moved, 'replaced', coalesce(cardinality(v_replaced), 0));
end $function$;

create or replace function public.submit_change_request(p_section_id uuid, p_request_type change_request_type, p_reason text, p_slot_id uuid DEFAULT NULL::uuid, p_day smallint DEFAULT NULL::smallint, p_start time without time zone DEFAULT NULL::time without time zone, p_end time without time zone DEFAULT NULL::time without time zone, p_classroom uuid DEFAULT NULL::uuid, p_details text DEFAULT NULL::text)
 RETURNS TABLE(request_id uuid, supporters integer, conflicts jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_sec  public.sections;
  v_id   uuid;
  v_key  text;
  v_prev public.change_requests;
  v_od smallint; v_os time; v_oe time;
  c      record;
  v_days text[] := array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
begin
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes envían solicitudes'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Escribe una justificación'; end if;

  select * into v_sec from public.sections where id = p_section_id;
  if not found then raise exception 'Sección no encontrada'; end if;
  if (select state from public.academic_periods where id = v_sec.period_id)
     not in ('horarios_en_elaboracion', 'horario_publicado') then
    raise exception 'En esta etapa no se reciben solicitudes de cambio';
  end if;
  if p_request_type = 'mover_horario' and (p_day is null or p_start is null or p_end is null) then
    raise exception 'Indica el nuevo día y horario';
  end if;
  if p_request_type = 'mover_horario' then
    select * into c from public.same_cycle_clashes(p_section_id, p_day, p_start, p_end) limit 1;
    if found then
      raise exception 'Ese horario choca con % · % (% %–%), del mismo %.º ciclo. No se podría aceptar: elige otra hora.',
        c.course_code, c.section_code, v_days[c.day_of_week],
        to_char(c.start_time, 'HH24:MI'), to_char(c.end_time, 'HH24:MI'), c.cycle;
    end if;
  end if;

  -- Último pedido de este alumno para el mismo cambio
  v_key := md5(concat_ws('|', p_section_id, p_request_type, p_day, p_start, p_end, p_classroom, lower(trim(p_details))));
  select * into v_prev from public.change_requests
   where student_id = auth.uid() and proposal_key = v_key
   order by created_at desc limit 1;
  if found and p_request_type = 'mover_horario' then
    if p_slot_id is not null then
      select day_of_week, start_time, end_time into v_od, v_os, v_oe from public.section_slots where id = p_slot_id;
    end if;
    if v_prev.status = 'aprobada'
       and not exists (select 1 from public.section_slots ss where ss.section_id = p_section_id
                        and ss.day_of_week = p_day and ss.start_time = p_start and ss.end_time = p_end) then
      raise exception 'La secretaría ya aceptó ese cambio. Se verá en tu horario cuando envíe el horario final.';
    end if;
    if v_prev.status = 'rechazada' and v_od is not null
       and v_prev.from_day = v_od and v_prev.from_start = v_os and v_prev.from_end = v_oe then
      raise exception 'La secretaría ya respondió «No aceptar» a ese cambio.%',
        coalesce(' Su mensaje: «' || nullif(trim(v_prev.reviewer_comment), '') || '».', '');
    end if;
  end if;

  insert into public.change_requests (period_id, student_id, section_id, slot_id, request_type,
    proposed_day, proposed_start, proposed_end, proposed_classroom, details, reason)
  values (v_sec.period_id, auth.uid(), p_section_id, p_slot_id, p_request_type,
    p_day, p_start, p_end, p_classroom, p_details, p_reason)
  on conflict (student_id, proposal_key) where status in ('pendiente','en_revision','en_conflicto')
  do update set reason = excluded.reason
  returning id, proposal_key into v_id, v_key;

  return query
  select v_id,
         (select count(*)::int from public.change_requests x
           where x.proposal_key = v_key and x.status in ('pendiente','en_revision','en_conflicto')),
         case when p_day is null then '[]'::jsonb else coalesce((
           select jsonb_agg(to_jsonb(y)) from public.slot_conflicts(
             v_sec.period_id, p_day, p_start, p_end, p_classroom, v_sec.teacher_id, v_sec.teacher_name,
             array[p_section_id]) y), '[]'::jsonb) end;
end $function$;

create or replace function public.close_pending_requests(p_proposal_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s      record;
  v_txt  text;
  v_ok   uuid[];
  v_no   uuid[];
  v_n    int := 0;
begin
  for s in
    select distinct sec.id, public.course_label(sec.id) as label
      from public.proposal_slots ps
      join public.sections sec on sec.id = ps.section_id
     where ps.proposal_id = p_proposal_id
  loop
    v_txt := public.section_schedule_text(s.id);

    with upd as (
      update public.change_requests cr
         set status = 'aprobada', resolved_at = now(),
             reviewer_comment = 'Tu pedido quedó en el horario final.'
       where cr.section_id = s.id and cr.status in ('pendiente','en_revision','en_conflicto')
         and cr.request_type = 'mover_horario'
         and exists (select 1 from public.section_slots ss
                      where ss.section_id = s.id and ss.day_of_week = cr.proposed_day
                        and ss.start_time = cr.proposed_start and ss.end_time = cr.proposed_end)
      returning cr.student_id)
    select array_agg(student_id) into v_ok from upd;

    with upd as (
      update public.change_requests cr
         set status = 'sin_respuesta', resolved_at = now(),
             reviewer_comment = 'La secretaría cerró el horario sin aplicar este pedido. Horario final: ' || v_txt || '.'
       where cr.section_id = s.id and cr.status in ('pendiente','en_revision','en_conflicto')
      returning cr.student_id)
    select array_agg(student_id) into v_no from upd;

    if v_ok is not null then
      perform public.notify(v_ok, 'solicitud', 'Tu pedido quedó en el horario final de ' || s.label,
        'Horario final: ' || v_txt || '.', '/regular/solicitudes');
      v_n := v_n + cardinality(v_ok);
    end if;
    if v_no is not null then
      perform public.notify(v_no, 'solicitud', 'La secretaría cerró el horario de ' || s.label,
        'Tu pedido no se aplicó. El horario final es: ' || v_txt || '.', '/regular/solicitudes');
      v_n := v_n + cardinality(v_no);
    end if;
  end loop;
  return v_n;
end $function$;

create or replace function public.reject_request_when_final()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if (select state from public.academic_periods where id = new.period_id) <> 'horarios_en_elaboracion' then
    raise exception 'En esta etapa ya no se reciben pedidos de cambio.';
  end if;
  if public.section_is_final(new.section_id) then
    raise exception 'La secretaría ya envió el horario final de este curso. Ya no se reciben pedidos.';
  end if;
  return new;
end $function$;

create or replace view public.v_change_demand with (security_invoker = true) as
 WITH g AS (
         SELECT cr.period_id,
            cr.section_id,
            cr.proposal_key,
            cr.request_type,
            cr.proposed_day,
            cr.proposed_start,
            cr.proposed_end,
            cr.proposed_classroom,
            min(cr.details) AS details,
            count(*)::integer AS supporters,
            min(cr.created_at) AS first_request_at,
            array_agg(cr.reason ORDER BY cr.created_at) AS reasons,
            (array_agg(cr.slot_id ORDER BY cr.created_at) FILTER (WHERE cr.slot_id IS NOT NULL))[1] AS slot_id,
            (array_agg(jsonb_build_object('day', cr.from_day, 'start', cr.from_start, 'end', cr.from_end) ORDER BY cr.created_at) FILTER (WHERE cr.from_day IS NOT NULL))[1] AS from_j
           FROM change_requests cr
          WHERE cr.status = ANY (ARRAY['pendiente'::change_request_status, 'en_revision'::change_request_status, 'en_conflicto'::change_request_status])
          GROUP BY cr.period_id, cr.section_id, cr.proposal_key, cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom
        )
 SELECT g.period_id,
    g.section_id,
    g.proposal_key,
    g.request_type,
    g.proposed_day,
    g.proposed_start,
    g.proposed_end,
    g.proposed_classroom,
    g.details,
    g.supporters,
    g.first_request_at,
    g.reasons,
    s.code AS section_code,
    c.code AS course_code,
    c.name AS course_name,
    s.teacher_id,
    rank() OVER (PARTITION BY g.section_id ORDER BY g.supporters DESC, g.first_request_at) AS rank,
    count(*) OVER (PARTITION BY g.section_id) > 1 AS has_competitors,
    COALESCE(g.from_j, request_origin(g.section_id, g.slot_id, g.proposed_day, g.proposed_start, g.proposed_end)) AS from_slot,
    ( SELECT jsonb_build_object('day', a.proposed_day, 'start', a.proposed_start, 'end', a.proposed_end) AS jsonb_build_object
           FROM change_requests a
          WHERE a.section_id = g.section_id AND a.status = 'aprobada'::change_request_status AND a.request_type = 'mover_horario'::change_request_type AND a.proposal_key <> g.proposal_key AND (a.from_day = ((g.from_j ->> 'day'::text)::smallint) AND a.from_start = ((g.from_j ->> 'start'::text)::time without time zone) AND a.from_end = ((g.from_j ->> 'end'::text)::time without time zone) AND NOT (EXISTS ( SELECT 1
                   FROM section_slots ss
                  WHERE ss.section_id = a.section_id AND ss.day_of_week = a.proposed_day AND ss.start_time = a.proposed_start AND ss.end_time = a.proposed_end)) OR a.proposed_day = ((g.from_j ->> 'day'::text)::smallint) AND a.proposed_start = ((g.from_j ->> 'start'::text)::time without time zone) AND a.proposed_end = ((g.from_j ->> 'end'::text)::time without time zone))
          ORDER BY a.resolved_at DESC NULLS LAST
         LIMIT 1) AS accepted_slot,
    s.teacher_name
   FROM g
     JOIN sections s ON s.id = g.section_id
     JOIN courses c ON c.id = s.course_id;

-- ---------- Cuentas ----------
create or replace function public.set_user_role(p_user_id uuid, p_role user_role, p_school_id uuid DEFAULT NULL::uuid)
 RETURNS profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.profiles;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede asignar roles'; end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'No puedes quitarte tu propio rol de administrador';
  end if;
  if p_role not in ('student', 'secretary', 'admin') then
    raise exception 'Solo hay tres roles: estudiante, secretaría o administrador';
  end if;

  update public.profiles
     set role = p_role,
         school_id = coalesce(p_school_id, school_id)
   where id = p_user_id
  returning * into v;
  if not found then raise exception 'Usuario no encontrado'; end if;

  perform public.notify(array[p_user_id], 'sistema', 'Tu rol cambió',
                        'Ahora tienes el rol: ' || case p_role::text when 'student' then 'estudiante' when 'secretary' then 'secretaría' else 'administrador' end, '/');
  return v;
end $function$;

create or replace function public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.accesos;
begin
  -- Solo Google demuestra que el correo es suyo. Esto también cierra el registro con contraseña.
  if coalesce(new.raw_app_meta_data ->> 'provider', '') <> 'google' then
    raise exception 'Las cuentas nuevas entran con Google';
  end if;

  select * into v from public.accesos where email = lower(new.email);
  if not found then
    raise exception 'El correo % no está en las listas de SICHA', new.email;
  end if;

  if v.role = 'teacher' then
    raise exception 'Los docentes no usan SICHA: envían su disponibilidad a la secretaría';
  end if;

  insert into public.profiles (id, email, full_name, code, role, es_prueba)
  values (new.id, lower(new.email), v.full_name, v.code, v.role, v.es_prueba);

  return new;
end $function$;

drop function public.link_teacher_name(text, uuid);

alter table public.accesos drop constraint accesos_role_check, drop constraint accesos_check;
alter table public.accesos
  add constraint accesos_role_check check (role in ('student', 'secretary', 'teacher', 'admin')),
  add constraint accesos_check check (
    (role = 'student' and code is not null and docente is null and not es_prueba)
    or (role = 'teacher' and code is null and (docente is null) = es_prueba)
    or (role in ('admin', 'secretary') and code is null and docente is null and not es_prueba));

-- Da acceso a una persona de secretaría: entra con Google con ese correo
create or replace function public.add_secretary(p_email text, p_full_name text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_email text := lower(trim(p_email)); v_role text;
begin
  if not public.is_admin() then raise exception 'Solo el administrador agrega a la secretaría'; end if;
  if coalesce(trim(p_full_name), '') = '' then raise exception 'Escribe el nombre'; end if;
  if v_email !~ '^[^@[:space:]]+@uni(\.edu)?\.pe$' then
    raise exception 'El correo debe ser de la UNI (@uni.pe o @uni.edu.pe)';
  end if;
  if exists (select 1 from public.profiles where email = v_email) then
    raise exception 'Esa persona ya entró a SICHA. Búscala en la lista y usa «Cambiar rol».';
  end if;
  select role::text into v_role from public.accesos where email = v_email;
  if v_role = 'secretary' then raise exception 'Ese correo ya tiene acceso como secretaría'; end if;
  if v_role is not null then
    raise exception 'Ese correo ya está en las listas como %.', case v_role when 'student' then 'estudiante' when 'teacher' then 'docente' else v_role end;
  end if;
  insert into public.accesos (email, role, full_name) values (v_email, 'secretary', trim(p_full_name));
end $$;

-- ---------- Historial ----------
create or replace function public.audit_label(p_table text, d jsonb)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when d is null then null
    when p_table in ('summer_selections', 'summer_course_settings', 'plan_courses') then
      (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'course_id')
      || case d ->> 'commitment' when 'seguro' then ' (sí o sí)' when 'opcional' then ' (opcional)' else '' end
    when p_table = 'plan_prerequisites' then
      (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'course_id')
      || ' pide ' || (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'prerequisite_id')
    when p_table = 'summer_selection_prereqs' then
      (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'prerequisite_id')
      || case when (d ->> 'declared_approved')::boolean then ' (declara haberlo aprobado)' else ' (declara no haberlo aprobado)' end
    when p_table = 'saved_schedule_sections' then public.audit_section_name(d ->> 'section_id')
    when p_table = 'sections' then
      coalesce((select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'course_id'), 'Curso')
      || ' · Sección ' || (d ->> 'code') || coalesce(' · ' || (d ->> 'teacher_name'), '')
    when p_table in ('section_slots', 'proposal_slots') then
      public.audit_section_name(d ->> 'section_id') || ' · '
      || (array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[(d ->> 'day_of_week')::int]
      || ' ' || left(d ->> 'start_time', 5) || '–' || left(d ->> 'end_time', 5)
      || coalesce(' · ' || (d ->> 'category'), '')
      || coalesce(' · ' || (select cr.name from public.classrooms cr where cr.id::text = d ->> 'classroom_id'), '')
      || coalesce(' · ' || (d ->> 'teacher_name'), '')
    when p_table = 'change_requests' then
      public.audit_section_name(d ->> 'section_id')
      || coalesce(' · ' || (array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[(d ->> 'proposed_day')::int]
                  || ' ' || left(d ->> 'proposed_start', 5) || '–' || left(d ->> 'proposed_end', 5), '')
      || coalesce(' · ' || (d ->> 'details'), '')
    when p_table = 'schedule_proposals' then
      'Horario de ' || coalesce(d ->> 'teacher_name', (select pr.full_name from public.profiles pr where pr.id::text = d ->> 'teacher_id'), 'un docente')
      || coalesce(' · ' || (select ap.name from public.academic_periods ap where ap.id::text = d ->> 'period_id'), '')
    when p_table = 'teacher_availability' then
      'Disponibilidad de ' || (d ->> 'teacher_name') || coalesce(' · ' || nullif((
        select string_agg((array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[(x ->> 'day_of_week')::int]
                          || ' ' || (x ->> 'start_time') || '–' || (x ->> 'end_time'), ', ')
        from jsonb_array_elements(d -> 'slots') x), ''), ' · sin horas anotadas')
    when p_table in ('summer_surveys', 'saved_schedules') then
      (select ap.name from public.academic_periods ap where ap.id::text = d ->> 'period_id')
      || coalesce(' · espera aprobar ' || (d ->> 'declared_recent_credits') || ' créditos', '')
    when p_table in ('profiles', 'accesos') then (d ->> 'full_name') || ' · ' || (d ->> 'email')
    when p_table = 'docentes' then d ->> 'full_name'
    when p_table = 'student_records' then
      (d ->> 'student_code')
      || coalesce(' · ' || (select a.full_name from public.accesos a where a.code = d ->> 'student_code'), '')
    when p_table = 'relative_cycle_ranges' then
      'Ciclo ' || (d ->> 'cycle') || coalesce(' · ' || (select s.code from public.schools s where s.id::text = d ->> 'school_id'), '')
    when p_table = 'courses' then public.pretty_course_name(d ->> 'name')
    when p_table = 'announcements' then d ->> 'title'
    else coalesce(d ->> 'name', d ->> 'code')
  end
$function$;

-- ---------- Permisos ----------
revoke execute on function public.can_schedule(), public.secretary_ids(), public.schedule_draft(uuid, text),
  public.open_schedule(uuid, text), public.save_teacher_availability(uuid, text, jsonb, text),
  public.period_pending_teachers(uuid), public.publish_schedule(uuid, text), public.add_secretary(text, text),
  public.summer_other_slots(uuid, text) from public, anon;
revoke execute on function public.secretary_ids(), public.schedule_draft(uuid, text),
  public.summer_other_slots(uuid, text) from authenticated;
grant execute on function public.can_schedule(), public.open_schedule(uuid, text),
  public.save_teacher_availability(uuid, text, jsonb, text), public.period_pending_teachers(uuid),
  public.publish_schedule(uuid, text), public.add_secretary(text, text) to authenticated;
