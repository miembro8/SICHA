-- Corrige el caso «devolver»: si el bloque ya está en su horario nuevo por un pedido aceptado
-- (y aplicado), un pedido posterior parte de ese horario. Al aceptarlo, el pedido anterior
-- (cuyo horario propuesto es el origen del nuevo) también queda «reemplazada».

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
           and ((cr.from_day = v_od and cr.from_start = v_os and cr.from_end = v_oe)
                or (cr.proposed_day = v_od and cr.proposed_start = v_os and cr.proposed_end = v_oe))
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
        AND ((a.from_day = (g.from_j->>'day')::smallint
              AND a.from_start = (g.from_j->>'start')::time
              AND a.from_end = (g.from_j->>'end')::time
              AND NOT EXISTS (SELECT 1 FROM public.section_slots ss
                               WHERE ss.section_id = a.section_id AND ss.day_of_week = a.proposed_day
                                 AND ss.start_time = a.proposed_start AND ss.end_time = a.proposed_end))
          OR (a.proposed_day = (g.from_j->>'day')::smallint
              AND a.proposed_start = (g.from_j->>'start')::time
              AND a.proposed_end = (g.from_j->>'end')::time))
      ORDER BY a.resolved_at DESC NULLS LAST LIMIT 1) AS accepted_slot
   FROM g
     JOIN public.sections s ON s.id = g.section_id
     JOIN public.courses c ON c.id = s.course_id;
