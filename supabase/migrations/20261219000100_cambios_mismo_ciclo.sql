-- Pedidos de cambio del ciclo regular (Helfer, 19 dic):
-- 1) Regla: cursos del mismo ciclo, misma escuela y MISMA SECCIÓN (A con A) no pueden chocar.
-- 2) Al aceptar un pedido de «mover horario», SICHA mueve el bloque una vez en el borrador
--    («Mi propuesta») del docente; si el nuevo horario choca con la regla, no deja aceptar.
-- 3) «Enviar horario final» se bloquea si quedan choques del mismo ciclo.

-- Bloques vigentes de una sección: los del borrador indicado si la sección está en él; si no, los publicados.
create or replace function public.effective_slots(p_period_id uuid, p_proposal_id uuid default null)
returns table (slot_id uuid, section_id uuid, day_of_week smallint, start_time time, end_time time)
language sql stable security definer set search_path = ''
as $$
  select ps.id, ps.section_id, ps.day_of_week, ps.start_time, ps.end_time
  from public.proposal_slots ps where p_proposal_id is not null and ps.proposal_id = p_proposal_id
  union all
  select ss.id, ss.section_id, ss.day_of_week, ss.start_time, ss.end_time
  from public.section_slots ss join public.sections s on s.id = ss.section_id
  where s.period_id = p_period_id
    and (p_proposal_id is null
         or not exists (select 1 from public.proposal_slots x where x.proposal_id = p_proposal_id and x.section_id = ss.section_id))
$$;

-- Choques de un horario (día, inicio, fin) de una sección con otros cursos del mismo ciclo,
-- misma escuela y misma letra de sección. p_ignore_slot: el bloque que se está moviendo.
create or replace function public.same_cycle_clashes(
  p_section_id uuid, p_day smallint, p_start time, p_end time,
  p_proposal_id uuid default null, p_ignore_slot uuid default null)
returns table (course_code text, course_name text, section_code text, cycle int,
               day_of_week smallint, start_time time, end_time time)
language sql stable security definer set search_path = ''
as $$
  with me as (
    select s.id, s.period_id, s.code, s.school_id, pc.cycle
    from public.sections s
    join public.study_plans sp on sp.school_id = s.school_id and sp.is_current
    join public.plan_courses pc on pc.plan_id = sp.id and pc.course_id = s.course_id
    where s.id = p_section_id and pc.cycle is not null
  )
  select distinct c.code, c.name, o.code, me.cycle, e.day_of_week, e.start_time, e.end_time
  from me
  join public.sections o on o.period_id = me.period_id and o.school_id = me.school_id
                        and o.code = me.code and o.id <> me.id and o.is_open
  join public.study_plans sp on sp.school_id = o.school_id and sp.is_current
  join public.plan_courses pc on pc.plan_id = sp.id and pc.course_id = o.course_id and pc.cycle = me.cycle
  join public.courses c on c.id = o.course_id
  join public.effective_slots(me.period_id, p_proposal_id) e on e.section_id = o.id
  where e.day_of_week = p_day
    and public.timerange(e.start_time, e.end_time) && public.timerange(p_start, p_end)
    and (p_ignore_slot is null or e.slot_id <> p_ignore_slot)
$$;
grant execute on function public.same_cycle_clashes(uuid, smallint, time, time, uuid, uuid) to authenticated;
revoke execute on function public.effective_slots(uuid, uuid) from public, anon;

-- Choques del mismo ciclo dentro de una propuesta (solo regular)
create or replace function public.proposal_cycle_clashes(p_proposal_id uuid)
returns table (proposal_slot_id uuid, course_code text, section_code text, cycle int,
               day_of_week smallint, start_time time, end_time time)
language sql stable security definer set search_path = ''
as $$
  select ps.id, x.course_code, x.section_code, x.cycle, x.day_of_week, x.start_time, x.end_time
  from public.schedule_proposals p
  join public.academic_periods ap on ap.id = p.period_id and ap.type = 'regular'
  join public.proposal_slots ps on ps.proposal_id = p.id
  cross join lateral public.same_cycle_clashes(ps.section_id, ps.day_of_week, ps.start_time, ps.end_time, p.id, ps.id) x
  where p.id = p_proposal_id
$$;
revoke execute on function public.proposal_cycle_clashes(uuid) from public, anon;

-- check_proposal: añade los choques del mismo ciclo (tipo 'mismo_ciclo')
create or replace function public.check_proposal(p_proposal_id uuid)
 returns table(proposal_slot_id uuid, conflict_type text, course_code text, section_code text, day_of_week smallint, start_time time without time zone, end_time time without time zone, classroom_name text, teacher_name text)
 language sql stable security definer set search_path to ''
as $function$
  select ps.id, x.conflict_type, x.course_code, x.section_code, x.day_of_week, x.start_time, x.end_time,
         x.classroom_name, x.teacher_name
  from public.schedule_proposals p
  join public.proposal_slots ps on ps.proposal_id = p.id
  join public.sections s on s.id = ps.section_id
  cross join lateral public.slot_conflicts(
    p.period_id, ps.day_of_week, ps.start_time, ps.end_time, ps.classroom_id,
    s.teacher_id, s.teacher_name,
    array(select distinct section_id from public.proposal_slots where proposal_id = p.id)) x
  where p.id = p_proposal_id and public.can_see_proposal(p)
  union all
  select a.id, case when a.classroom_id = b.classroom_id then 'aula_ocupada' else 'docente_ocupado' end,
         c.code, s.code, b.day_of_week, b.start_time, b.end_time, cr.name, null
  from public.proposal_slots a
  join public.proposal_slots b on b.proposal_id = a.proposal_id and b.id <> a.id
       and b.day_of_week = a.day_of_week
       and public.timerange(a.start_time, a.end_time) && public.timerange(b.start_time, b.end_time)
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

-- Borrador del docente de un periodo (lo crea copiando sus bloques actuales si no existe)
create or replace function public.teacher_draft(p_period_id uuid, p_teacher_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from public.schedule_proposals
   where period_id = p_period_id and teacher_id = p_teacher_id and status = 'borrador'
   order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  insert into public.schedule_proposals (period_id, teacher_id, status, version)
  values (p_period_id, p_teacher_id, 'borrador',
          coalesce((select max(version) from public.schedule_proposals
                    where period_id = p_period_id and teacher_id = p_teacher_id), 0) + 1)
  returning id into v_id;

  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category)
  select v_id, ss.section_id, ss.day_of_week, ss.start_time, ss.end_time, ss.classroom_id, ss.category
  from public.section_slots ss join public.sections s on s.id = ss.section_id
  where s.period_id = p_period_id and s.teacher_id = p_teacher_id;
  return v_id;
end $$;
revoke execute on function public.teacher_draft(uuid, uuid) from public, anon, authenticated;

-- Resolver un grupo de pedidos. Al aceptar «mover horario»: valida la regla y mueve el bloque en el borrador.
drop function if exists public.resolve_change_group(text, public.change_request_status, text);
create function public.resolve_change_group(p_proposal_key text, p_status public.change_request_status, p_comment text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  r        public.change_requests;
  v_sec    public.sections;
  v_slot   uuid;
  v_od     smallint;
  v_os     time;
  v_oe     time;
  v_draft  uuid;
  v_ps     uuid;
  v_clash  record;
  v_moved  boolean := false;
  v_n      int;
  v_students uuid[];
  v_days   text[] := array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
begin
  select * into r from public.change_requests
   where proposal_key = p_proposal_key order by (slot_id is null), created_at limit 1;
  if not found then raise exception 'Solicitud no encontrada'; end if;
  select * into v_sec from public.sections where id = r.section_id;

  if not (public.my_role() = 'admin' or v_sec.teacher_id = auth.uid()) then
    raise exception 'Solo el docente del curso o el administrador puede resolver';
  end if;

  if p_status = 'aprobada' and r.request_type = 'mover_horario' and r.proposed_day is not null
     and v_sec.teacher_id is not null
     and exists (select 1 from public.change_requests where proposal_key = p_proposal_key
                 and status in ('pendiente','en_revision','en_conflicto')) then
    v_draft := public.teacher_draft(v_sec.period_id, v_sec.teacher_id);

    -- Bloque a mover: el que señaló el alumno; si no, el de igual duración (mismo día primero)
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

    if v_slot is not null then
      select id into v_ps from public.proposal_slots
       where proposal_id = v_draft and section_id = r.section_id
         and day_of_week = v_od and start_time = v_os and end_time = v_oe
       limit 1;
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
    end if;
  end if;

  update public.change_requests
     set status = p_status, reviewer_comment = p_comment,
         resolved_by = case when p_status in ('aprobada','rechazada') then auth.uid() end,
         resolved_at = case when p_status in ('aprobada','rechazada') then now() end
   where proposal_key = p_proposal_key and status in ('pendiente','en_revision','en_conflicto');
  get diagnostics v_n = row_count;

  select array_agg(student_id) into v_students from public.change_requests where proposal_key = p_proposal_key;
  perform public.notify(v_students, 'solicitud', 'Tu solicitud de cambio: ' || replace(p_status::text, '_', ' '),
                        p_comment, '/regular/solicitudes');
  return jsonb_build_object('updated', v_n, 'moved', v_moved);
end $$;
grant execute on function public.resolve_change_group(text, public.change_request_status, text) to authenticated;

-- Enviar: también bloquea choques del mismo ciclo
create or replace function public.transition_proposal(p_proposal_id uuid, p_action text, p_comment text default null)
 returns schedule_proposals language plpgsql security definer set search_path to ''
as $function$
declare
  v    public.schedule_proposals;
  r    public.user_role := public.my_role();
  prev public.proposal_status;
  nxt  public.proposal_status;
  c    record;
  v_days text[] := array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
begin
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  prev := v.status;

  if p_action = 'enviar' then
    if v.teacher_id <> auth.uid() and r <> 'admin' then raise exception 'Solo el docente puede enviarla'; end if;
    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;
    if exists (select 1 from public.check_proposal(p_proposal_id) where conflict_type = 'aula_ocupada') then
      raise exception 'La propuesta tiene cruces de aula. Revísalos antes de enviarla';
    end if;
    select * into c from public.proposal_cycle_clashes(p_proposal_id) limit 1;
    if found then
      raise exception 'Tu horario choca con % · % (% %–%), del mismo %.º ciclo. Mueve el bloque antes de enviarlo.',
        c.course_code, c.section_code, v_days[c.day_of_week],
        to_char(c.start_time, 'HH24:MI'), to_char(c.end_time, 'HH24:MI'), c.cycle;
    end if;
    nxt := 'aprobada';
  elsif p_action in ('devolver', 'rechazar') then
    if r <> 'admin' then raise exception 'Solo el administrador puede devolver o rechazar un horario enviado'; end if;
    if prev <> 'aprobada' then raise exception 'Solo se devuelve o rechaza un horario enviado'; end if;
    nxt := case p_action when 'devolver' then 'borrador' else 'rechazada' end;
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
    delete from public.section_slots
     where section_id in (select distinct section_id from public.proposal_slots where proposal_id = p_proposal_id);
    insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category)
    select section_id, day_of_week, start_time, end_time, classroom_id, category
    from public.proposal_slots where proposal_id = p_proposal_id;

    perform public.notify(
      array(select distinct ss.student_id from public.saved_schedule_sections sss
            join public.saved_schedules ss on ss.id = sss.saved_schedule_id
            where sss.section_id in (select section_id from public.proposal_slots where proposal_id = p_proposal_id)),
      'horario', 'Cambió el horario de uno de tus cursos', p_comment, '/regular/horarios');
  else
    perform public.notify(array[v.teacher_id], 'propuesta',
      case nxt when 'borrador' then 'El administrador te devolvió tu horario para corregirlo'
               else 'El administrador rechazó tu horario' end,
      p_comment, '/docente/horario');
  end if;
  return v;
end $function$;
