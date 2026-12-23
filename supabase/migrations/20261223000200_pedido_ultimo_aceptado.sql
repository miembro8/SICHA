-- Regla (Helfer, 23 dic):
-- 1) Vale el último horario que acepta el docente para un bloque. El bloque se mueve a ese horario
--    y el pedido aceptado antes pasa a «reemplazada», con aviso a sus alumnos.
-- 2) Al enviar el horario final, los pedidos sin responder se cierran: si el horario final ya
--    coincide con lo pedido quedan «aprobada»; si no, «sin_respuesta». En ambos casos se avisa
--    al alumno con el horario final de la clase.

-- Texto «Martes 13:00–15:00, Jueves 14:00–16:00» con el horario vigente de una sección
create or replace function public.section_schedule_text(p_section_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(string_agg(
           (array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[day_of_week]
           || ' ' || to_char(start_time, 'HH24:MI') || '–' || to_char(end_time, 'HH24:MI'),
           ', ' order by day_of_week, start_time), 'sin horario')
  from public.section_slots where section_id = p_section_id
$$;

create or replace function public.resolve_change_group(p_proposal_key text, p_status public.change_request_status, p_comment text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
               reviewer_comment = 'El docente eligió otro horario: ' || v_days[r.proposed_day] || ' '
                 || to_char(r.proposed_start, 'HH24:MI') || '–' || to_char(r.proposed_end, 'HH24:MI')
         where cr.section_id = r.section_id and cr.status = 'aprobada'
           and cr.request_type = 'mover_horario' and cr.proposal_key <> p_proposal_key
           and cr.from_day = v_od and cr.from_start = v_os and cr.from_end = v_oe
        returning cr.student_id)
      select array_agg(student_id) into v_replaced from upd;

      if v_replaced is not null then
        select c.code || ' · ' || v_sec.code into v_course from public.courses c where c.id = v_sec.course_id;
        perform public.notify(v_replaced, 'solicitud', 'El docente eligió otro horario para ' || v_course,
          'Tu cambio aceptado fue reemplazado. El nuevo horario de la clase será '
            || v_days[r.proposed_day] || ' ' || to_char(r.proposed_start, 'HH24:MI') || '–'
            || to_char(r.proposed_end, 'HH24:MI') || '.',
          '/regular/solicitudes');
      end if;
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
  return jsonb_build_object('updated', v_n, 'moved', v_moved, 'replaced', coalesce(cardinality(v_replaced), 0));
end $$;

-- Cierra los pedidos sin responder de las secciones de un horario recién enviado
create or replace function public.close_pending_requests(p_proposal_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  s      record;
  v_txt  text;
  v_ok   uuid[];
  v_no   uuid[];
  v_n    int := 0;
begin
  for s in
    select distinct sec.id, sec.code, c.code as course_code
      from public.proposal_slots ps
      join public.sections sec on sec.id = ps.section_id
      join public.courses c on c.id = sec.course_id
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
             reviewer_comment = 'El docente cerró su horario sin aplicar este pedido. Horario final: ' || v_txt || '.'
       where cr.section_id = s.id and cr.status in ('pendiente','en_revision','en_conflicto')
      returning cr.student_id)
    select array_agg(student_id) into v_no from upd;

    if v_ok is not null then
      perform public.notify(v_ok, 'solicitud', 'Tu pedido quedó en el horario final de ' || s.course_code || ' · ' || s.code,
        'Horario final: ' || v_txt || '.', '/regular/solicitudes');
      v_n := v_n + cardinality(v_ok);
    end if;
    if v_no is not null then
      perform public.notify(v_no, 'solicitud', 'El docente cerró el horario de ' || s.course_code || ' · ' || s.code,
        'Tu pedido no se aplicó. El horario final es: ' || v_txt || '.', '/regular/solicitudes');
      v_n := v_n + cardinality(v_no);
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public.close_pending_requests(uuid) from public, anon, authenticated;

create or replace function public.transition_proposal(p_proposal_id uuid, p_action text, p_comment text default null)
returns public.schedule_proposals language plpgsql security definer set search_path = '' as $$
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

    perform public.close_pending_requests(p_proposal_id);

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
end $$;

-- La vista de demanda indica si ya hay otro horario aceptado para el mismo bloque
create or replace view public.v_change_demand with (security_invoker = true) as
 WITH g AS (
         SELECT cr.period_id, cr.section_id, cr.proposal_key, cr.request_type,
            cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom,
            min(cr.details) AS details,
            count(*)::integer AS supporters,
            min(cr.created_at) AS first_request_at,
            array_agg(cr.reason ORDER BY cr.created_at) AS reasons,
            (array_agg(cr.slot_id ORDER BY cr.created_at) FILTER (WHERE cr.slot_id IS NOT NULL))[1] AS slot_id,
            (array_agg(jsonb_build_object('day', cr.from_day, 'start', cr.from_start, 'end', cr.from_end) ORDER BY cr.created_at) FILTER (WHERE cr.from_day IS NOT NULL))[1] AS from_j
           FROM public.change_requests cr
          WHERE cr.status = ANY (ARRAY['pendiente'::public.change_request_status, 'en_revision'::public.change_request_status, 'en_conflicto'::public.change_request_status])
          GROUP BY cr.period_id, cr.section_id, cr.proposal_key, cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom
        )
 SELECT g.period_id, g.section_id, g.proposal_key, g.request_type,
    g.proposed_day, g.proposed_start, g.proposed_end, g.proposed_classroom,
    g.details, g.supporters, g.first_request_at, g.reasons,
    s.code AS section_code, c.code AS course_code, c.name AS course_name, s.teacher_id,
    rank() OVER (PARTITION BY g.section_id ORDER BY g.supporters DESC, g.first_request_at) AS rank,
    count(*) OVER (PARTITION BY g.section_id) > 1 AS has_competitors,
    COALESCE(g.from_j, public.request_origin(g.section_id, g.slot_id, g.proposed_day, g.proposed_start, g.proposed_end)) AS from_slot,
    (SELECT jsonb_build_object('day', a.proposed_day, 'start', a.proposed_start, 'end', a.proposed_end)
       FROM public.change_requests a
      WHERE a.section_id = g.section_id AND a.status = 'aprobada' AND a.request_type = 'mover_horario'
        AND a.proposal_key <> g.proposal_key
        AND a.from_day = (g.from_j->>'day')::smallint
        AND a.from_start = (g.from_j->>'start')::time
        AND a.from_end = (g.from_j->>'end')::time
        AND NOT EXISTS (SELECT 1 FROM public.section_slots ss
                         WHERE ss.section_id = a.section_id AND ss.day_of_week = a.proposed_day
                           AND ss.start_time = a.proposed_start AND ss.end_time = a.proposed_end)
      ORDER BY a.resolved_at DESC NULLS LAST LIMIT 1) AS accepted_slot
   FROM g
     JOIN public.sections s ON s.id = g.section_id
     JOIN public.courses c ON c.id = s.course_id;
