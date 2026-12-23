-- Helfer (19 dic): el alumno no debe poder pedir un cambio que choque con otro curso
-- del mismo ciclo y sección. La base lo rechaza al crear el pedido (no solo la web).
create or replace function public.submit_change_request(p_section_id uuid, p_request_type change_request_type, p_reason text, p_slot_id uuid default null, p_day smallint default null, p_start time default null, p_end time default null, p_classroom uuid default null, p_details text default null)
 returns table(request_id uuid, supporters integer, conflicts jsonb)
 language plpgsql security definer set search_path to ''
as $function$
declare
  v_sec public.sections;
  v_id  uuid;
  v_key text;
  c     record;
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

  insert into public.change_requests (period_id, student_id, section_id, slot_id, request_type,
    proposed_day, proposed_start, proposed_end, proposed_classroom, details, reason)
  values (v_sec.period_id, auth.uid(), p_section_id, p_slot_id, p_request_type,
    p_day, p_start, p_end, p_classroom, p_details, p_reason)
  on conflict (student_id, proposal_key) do update set reason = excluded.reason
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
