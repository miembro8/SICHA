-- Helfer, 23 dic: se quita «Rechazar» un horario enviado; el admin solo puede «Devolver».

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

