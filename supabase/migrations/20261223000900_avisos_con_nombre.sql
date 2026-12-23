-- Avisos más claros (Helfer, 23 dic): el nombre del curso resalta en toda la web, también en los avisos.
-- «Cambió el horario de…» solo se envía si el horario de la sección cambió de verdad, con antes y después.

create or replace function public.pretty_course_name(p_name text)
returns text language sql immutable set search_path = '' as $$
  select string_agg(
           case when w ~* '^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$' then upper(w)
                when n > 1 and w = any (array['de','del','la','las','el','los','y','e','o','u','en','para','por','a','al','con']) then w
                else upper(left(w, 1)) || substr(w, 2) end, ' ' order by n)
  from unnest(regexp_split_to_array(lower(trim(p_name)), '\s+')) with ordinality as t(w, n)
$$;

-- «Optimizacion en Ingenieria Estadistica · Sección A»
create or replace function public.course_label(p_section_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select public.pretty_course_name(c.name) || ' · Sección ' || s.code
    from public.sections s join public.courses c on c.id = s.course_id
   where s.id = p_section_id
$$;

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
             reviewer_comment = 'El docente cerró su horario sin aplicar este pedido. Horario final: ' || v_txt || '.'
       where cr.section_id = s.id and cr.status in ('pendiente','en_revision','en_conflicto')
      returning cr.student_id)
    select array_agg(student_id) into v_no from upd;

    if v_ok is not null then
      perform public.notify(v_ok, 'solicitud', 'Tu pedido quedó en el horario final de ' || s.label,
        'Horario final: ' || v_txt || '.', '/regular/solicitudes');
      v_n := v_n + cardinality(v_ok);
    end if;
    if v_no is not null then
      perform public.notify(v_no, 'solicitud', 'El docente cerró el horario de ' || s.label,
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
  s    record;
  v_old jsonb;
  v_new text;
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
    insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category)
    select section_id, day_of_week, start_time, end_time, classroom_id, category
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
    perform public.notify(array[v.teacher_id], 'propuesta',
      case nxt when 'borrador' then 'El administrador te devolvió tu horario para corregirlo'
               else 'El administrador rechazó tu horario' end,
      p_comment, '/docente/horario');
  end if;
  return v;
end $$;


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
   where proposal_key = p_proposal_key and status in ('pendiente','en_revision','en_conflicto')
   order by (slot_id is null), created_at limit 1;
  if not found then raise exception 'Esta solicitud ya fue respondida o retirada.'; end if;
  select * into v_sec from public.sections where id = r.section_id;

  if not (public.my_role() = 'admin' or v_sec.teacher_id = auth.uid()) then
    raise exception 'Solo el docente del curso o el administrador puede resolver';
  end if;

  if p_status = 'aprobada' and r.request_type = 'mover_horario' and r.proposed_day is not null
     and v_sec.teacher_id is not null then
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
           and ((cr.from_day = v_od and cr.from_start = v_os and cr.from_end = v_oe)
                or (cr.proposed_day = v_od and cr.proposed_start = v_os and cr.proposed_end = v_oe))
        returning cr.student_id)
      select array_agg(student_id) into v_replaced from upd;

      if v_replaced is not null then
        v_course := public.course_label(v_sec.id);
        perform public.notify(v_replaced, 'solicitud', 'El docente eligió otro horario para ' || v_course,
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
    case p_status when 'aprobada' then 'El docente aceptó tu pedido de cambio en '
                  when 'rechazada' then 'El docente no aceptó tu pedido de cambio en '
                  else 'Tu pedido de cambio en ' end || public.course_label(v_sec.id),
    p_comment, '/regular/solicitudes');
  return jsonb_build_object('updated', v_n, 'moved', v_moved, 'replaced', coalesce(cardinality(v_replaced), 0));
end $$;

