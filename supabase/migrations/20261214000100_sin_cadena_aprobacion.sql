-- =====================================================================
-- SICHA · Sin cadena de aprobación (decidido por Helfer, 14 dic 2026)
-- =====================================================================
-- Ya no hay validación del jefe de departamento, director de escuela ni
-- decano. El flujo es solo estudiantes ↔ docente, y el admin publica.
--
--   * Cuando el docente pulsa «Enviar», su horario queda como FINAL
--     (estado `aprobada`, que en la web se muestra como «Enviada») y se
--     aplica al horario vigente. No hay revisores intermedios.
--   * El admin (administrador total) puede devolver un horario enviado
--     al docente para que lo corrija, o rechazarlo.
--   * Los roles dept_head / director / dean dejan de usarse: quienes los
--     tenían pasan a docente (conservan su escuela y departamento) y ya
--     no se pueden asignar.
--   * No se borra nada: los valores del enum y la bitácora
--     (approval_log) se quedan para el historial.

-- ---------- 1. Usuarios con roles de la cadena → docente ----------
update public.profiles
   set role = 'teacher'
 where role in ('dept_head', 'director', 'dean');

alter table public.profiles drop constraint if exists profiles_sin_cadena_aprobacion;
alter table public.profiles add constraint profiles_sin_cadena_aprobacion
  check (role not in ('dept_head', 'director', 'dean'));

-- ---------- 2. Propuestas que esperaban a un revisor → enviadas ----------
do $$
declare p record;
begin
  for p in select id, status from public.schedule_proposals
           where status in ('pendiente_jefe', 'pendiente_director', 'pendiente_decano')
  loop
    update public.schedule_proposals
       set status = 'aprobada', resolved_at = now(), updated_at = now()
     where id = p.id;

    delete from public.section_slots
     where section_id in (select distinct section_id from public.proposal_slots where proposal_id = p.id);
    insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category)
    select section_id, day_of_week, start_time, end_time, classroom_id, category
    from public.proposal_slots where proposal_id = p.id;

    insert into public.approval_log (proposal_id, actor_id, actor_role, action, from_status, to_status, comment)
    values (p.id, null, null, 'enviar', p.status, 'aprobada',
            'Se quitó la cadena de aprobación: el horario enviado queda como final');
  end loop;
end $$;

-- ---------- 3. Asignar roles: solo estudiante, docente o admin ----------
create or replace function public.set_user_role(
  p_user_id uuid, p_role public.user_role,
  p_school_id uuid default null, p_department_id uuid default null)
returns public.profiles language plpgsql security definer set search_path = ''
as $$
declare v public.profiles;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede asignar roles'; end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'No puedes quitarte tu propio rol de administrador';
  end if;
  if p_role not in ('student', 'teacher', 'admin') then
    raise exception 'Solo hay tres roles: estudiante, docente o administrador';
  end if;

  update public.profiles
     set role = p_role,
         school_id = coalesce(p_school_id, school_id),
         department_id = coalesce(p_department_id, department_id)
   where id = p_user_id
  returning * into v;
  if not found then raise exception 'Usuario no encontrado'; end if;

  perform public.notify(array[p_user_id], 'sistema', 'Tu rol cambió',
                        'Ahora tienes el rol: ' || p_role::text, '/');
  return v;
end $$;

-- ---------- 4. Ver propuestas: el docente las suyas, el admin todas ----------
create or replace function public.can_see_proposal(p public.schedule_proposals)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.my_role() = 'admin' or p.teacher_id = auth.uid()
$$;

-- ---------- 5. Enviar / devolver / rechazar (sin revisores intermedios) ----------
-- enviar:   docente (o admin), desde borrador → queda final y se aplica
-- devolver: admin, desde enviada → borrador para que el docente corrija
-- rechazar: admin, desde enviada → rechazada (final)
create or replace function public.transition_proposal(
  p_proposal_id uuid, p_action text, p_comment text default null)
returns public.schedule_proposals language plpgsql security definer set search_path = ''
as $$
declare
  v    public.schedule_proposals;
  r    public.user_role := public.my_role();
  prev public.proposal_status;
  nxt  public.proposal_status;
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

  -- Al enviar, el horario del docente pasa al horario vigente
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
      'horario', 'Cambió el horario de uno de tus cursos', p_comment, '/horarios');
  else
    perform public.notify(array[v.teacher_id], 'propuesta',
      case nxt when 'borrador' then 'El administrador te devolvió tu horario para corregirlo'
               else 'El administrador rechazó tu horario' end,
      p_comment, '/docente/horario');
  end if;
  return v;
end $$;

-- ---------- 6. Horarios enviados (para el admin) ----------
create or replace function public.proposals_waiting_for_me()
returns setof public.schedule_proposals language sql stable security definer set search_path = ''
as $$
  select * from public.schedule_proposals p
  where public.my_role() = 'admin' and p.status = 'aprobada'
  order by p.submitted_at desc nulls last
$$;

-- ---------- 7. Solicitudes de cambio: las resuelve el docente (o el admin) ----------
create or replace function public.resolve_change_group(
  p_proposal_key text, p_status public.change_request_status, p_comment text default null)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_section uuid;
  v_n int;
  v_students uuid[];
begin
  select section_id into v_section from public.change_requests where proposal_key = p_proposal_key limit 1;
  if v_section is null then raise exception 'Solicitud no encontrada'; end if;

  if not (public.my_role() = 'admin'
          or exists (select 1 from public.sections where id = v_section and teacher_id = auth.uid())) then
    raise exception 'Solo el docente del curso o el administrador puede resolver';
  end if;

  update public.change_requests
     set status = p_status, reviewer_comment = p_comment,
         resolved_by = case when p_status in ('aprobada','rechazada') then auth.uid() end,
         resolved_at = case when p_status in ('aprobada','rechazada') then now() end
   where proposal_key = p_proposal_key and status in ('pendiente','en_revision','en_conflicto');
  get diagnostics v_n = row_count;

  select array_agg(student_id) into v_students from public.change_requests where proposal_key = p_proposal_key;
  perform public.notify(v_students, 'solicitud', 'Tu solicitud de cambio: ' || replace(p_status::text, '_', ' '),
                        p_comment, '/horarios/solicitudes');
  return v_n;
end $$;

-- ---------- 8. Verano: «Enviar» solo tras el recuento final ----------
-- Igual que antes, pero ahora el envío pasa de borrador a `aprobada`.
create or replace function public.summer_guard_submit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  per public.academic_periods;
  bad text;
begin
  if not (old.status = 'borrador' and new.status = 'aprobada') then return new; end if;
  select * into per from public.academic_periods where id = new.period_id;
  if per.type <> 'verano' then return new; end if;

  if per.state::text <> 'cursos_confirmados' then
    raise exception 'En verano se envía el horario después de las sugerencias y la confirmación final de los alumnos';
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

-- ---------- 9. Recuento final: el aviso al docente ya no habla de aprobación ----------
-- (misma función que en 20261210001310, solo cambia ese texto)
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
          'propuesta', r.code || ' se abre: ya puedes enviar tu horario final',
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
