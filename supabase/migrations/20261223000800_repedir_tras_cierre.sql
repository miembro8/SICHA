-- Helfer, 23 dic: volver a pedir un horario que quedó «Reemplazado» o «No se aplicó» crea un
-- pedido NUEVO y pendiente (el viejo queda como historial). Antes el envío solo cambiaba el
-- motivo del pedido cerrado y el docente no veía nada.
--  * La unicidad (alumno, cambio) pasa a valer solo para pedidos abiertos.
--  * Si ese mismo cambio ya está aceptado y aún no aplicado, o el docente ya lo rechazó desde
--    el mismo horario, se explica en vez de duplicarlo.
--  * resolve_change_group y section_change_groups solo miran los pedidos abiertos / el último.

alter table public.change_requests drop constraint change_requests_student_id_proposal_key_key;
create unique index change_requests_open_unique on public.change_requests (student_id, proposal_key)
  where status in ('pendiente','en_revision','en_conflicto');

create or replace function public.submit_change_request(p_section_id uuid, p_request_type public.change_request_type, p_reason text,
  p_slot_id uuid default null, p_day smallint default null, p_start time default null, p_end time default null,
  p_classroom uuid default null, p_details text default null)
returns table(request_id uuid, supporters integer, conflicts jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  v_sec  public.sections;
  v_id   uuid;
  v_key  text;
  v_prev public.change_requests;
  v_od smallint; v_os time; v_oe time;
  c      record;
  v_days text[] := array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
begin
  if public.my_role() <> 'student' then raise exception 'Solo los estudiantes envían solicitudes'; end if;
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
      raise exception 'Ese horario choca con % · % (% %–%), del mismo %.º ciclo. El docente no podría aceptarlo: elige otra hora.',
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
      raise exception 'El docente ya aceptó ese cambio. Se verá en tu horario cuando envíe su horario final.';
    end if;
    if v_prev.status = 'rechazada' and v_od is not null
       and v_prev.from_day = v_od and v_prev.from_start = v_os and v_prev.from_end = v_oe then
      raise exception 'El docente ya respondió «No aceptar» a ese cambio.%',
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
end $$;

create or replace function public.section_change_groups(p_section_id uuid)
returns table(request_type public.change_request_type, proposed_day smallint, proposed_start time, proposed_end time,
              details text, supporters integer, mine boolean, my_status public.change_request_status)
language sql stable security definer set search_path = '' as $$
  select cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end,
         min(cr.details),
         count(*) filter (where cr.status in ('pendiente','en_revision','en_conflicto'))::int,
         bool_or(cr.student_id = auth.uid()),
         (array_agg(cr.status order by cr.created_at desc) filter (where cr.student_id = auth.uid()))[1]
  from public.change_requests cr
  where cr.section_id = p_section_id
    and auth.uid() is not null
  group by cr.proposal_key, cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end
  having count(*) filter (where cr.status in ('pendiente','en_revision','en_conflicto')) > 0
      or bool_or(cr.student_id = auth.uid())
  order by 6 desc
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
        select c.code || ' · ' || v_sec.code into v_course from public.courses c where c.id = v_sec.course_id;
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
  perform public.notify(v_students, 'solicitud', 'Tu solicitud de cambio: ' || replace(p_status::text, '_', ' '),
                        p_comment, '/regular/solicitudes');
  return jsonb_build_object('updated', v_n, 'moved', v_moved, 'replaced', coalesce(cardinality(v_replaced), 0));
end $$;

