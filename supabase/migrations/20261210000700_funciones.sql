-- =====================================================================
-- SICHA · 07 · Funciones (RPC) que usa el frontend
-- =====================================================================
-- Toda escritura con reglas de negocio pasa por aquí, no por la tabla directa.

-- =========================== ADMIN ==================================

-- Panel de admin: asignar rol y ámbito (escuela / departamento)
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
  if p_role = 'dept_head' and p_department_id is null then
    raise exception 'Un jefe de departamento necesita un departamento';
  end if;
  if p_role = 'director' and p_school_id is null then
    raise exception 'Un director necesita una escuela (EPIES o EPIEC)';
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

create or replace function public.set_user_active(p_user_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  if p_user_id = auth.uid() then raise exception 'No puedes desactivarte a ti mismo'; end if;
  update public.profiles set is_active = p_active where id = p_user_id;
end $$;

-- Cambiar la etapa de un periodo (abre / cierra sondeo, publica, etc.)
create or replace function public.set_period_state(
  p_period_id uuid, p_state public.period_state, p_comment text default null)
returns public.academic_periods language plpgsql security definer set search_path = ''
as $$
declare v public.academic_periods;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;

  update public.academic_periods set state = p_state where id = p_period_id returning * into v;
  if not found then raise exception 'Periodo no encontrado'; end if;

  update public.period_state_history set comment = p_comment
   where id = (select max(id) from public.period_state_history where period_id = p_period_id);

  -- Avisos a todos los alumnos en los hitos importantes
  if p_state in ('sondeo_abierto', 'sondeo_cerrado', 'cursos_confirmados', 'horario_publicado') then
    perform public.notify(
      array(select id from public.profiles where role = 'student' and is_active),
      case when v.type = 'verano' then 'sondeo' else 'horario' end,
      v.name || ': ' || replace(p_state::text, '_', ' '),
      case p_state
        when 'sondeo_abierto' then 'Ya puedes elegir tus cursos.' ||
             coalesce(' Cierra el ' || to_char(v.survey_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')
        when 'sondeo_cerrado' then 'El sondeo cerró. Ya no se aceptan cambios.'
        when 'cursos_confirmados' then 'Revisa qué cursos se abrirán.'
        else 'El horario oficial ya está publicado.' end,
      case when v.type = 'verano' then '/verano' else '/horarios' end);
  end if;
  return v;
end $$;

-- Publicar el horario: congela una versión y avisa a todos
create or replace function public.publish_schedule(p_period_id uuid, p_note text default null)
returns public.schedule_versions language plpgsql security definer set search_path = ''
as $$
declare v public.schedule_versions;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede publicar el horario'; end if;

  insert into public.schedule_versions (period_id, version, note, snapshot, published_by)
  values (
    p_period_id,
    coalesce((select max(version) from public.schedule_versions where period_id = p_period_id), 0) + 1,
    p_note,
    coalesce((select jsonb_agg(to_jsonb(s) order by s.course_code, s.section_code, s.day_of_week, s.start_time)
              from public.v_schedule s where s.period_id = p_period_id), '[]'::jsonb),
    auth.uid())
  returning * into v;

  perform public.set_period_state(p_period_id, 'horario_publicado', 'Versión ' || v.version);
  return v;
end $$;

-- Vincular un nombre de docente del horario histórico con su cuenta
create or replace function public.link_teacher_name(p_teacher_name text, p_teacher_id uuid)
returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  update public.sections set teacher_id = p_teacher_id
   where upper(trim(teacher_name)) = upper(trim(p_teacher_name));
  get diagnostics n = row_count;
  update public.section_slots set teacher_id = p_teacher_id
   where upper(trim(teacher_name)) = upper(trim(p_teacher_name));
  return n;
end $$;

-- ========================== ALUMNO ==================================

-- Datos académicos del alumno conectado
create or replace function public.my_academic_context(p_period_id uuid default null)
returns table (
  student_code text, school_id uuid, school_code text,
  official_credits int, declared_recent_credits int, total_credits int,
  relative_cycle smallint, has_record boolean, has_debt boolean)
language sql stable security definer set search_path = ''
as $$
  with me as (select * from public.profiles where id = auth.uid())
  select
    me.code,
    coalesce(sr.school_id, me.school_id),
    sc.code,
    coalesce(sr.total_credits_approved, 0),
    coalesce(sv.declared_recent_credits, 0),
    coalesce(sr.total_credits_approved, 0) + coalesce(sv.declared_recent_credits, 0),
    public.relative_cycle_for(coalesce(sr.school_id, me.school_id),
      coalesce(sr.total_credits_approved, 0) + coalesce(sv.declared_recent_credits, 0)),
    sr.student_code is not null,
    exists (select 1 from public.debtors d where d.student_code = me.code and d.is_active)
  from me
  left join public.student_records sr on sr.student_code = me.code
  left join public.schools sc on sc.id = coalesce(sr.school_id, me.school_id)
  left join public.summer_surveys sv on sv.student_id = me.id and sv.period_id = p_period_id
$$;

-- Cursos que el alumno puede ver/elegir: los de su plan hasta su ciclo relativo
-- (los electivos sin ciclo siempre se muestran).
create or replace function public.my_eligible_courses(p_period_id uuid default null)
returns table (
  course_id uuid, course_code text, course_name text, credits int,
  cycle smallint, course_type public.plan_course_type, prerequisites jsonb)
language sql stable security definer set search_path = ''
as $$
  select v.course_id, v.course_code, v.course_name, v.credits, v.cycle, v.course_type, v.prerequisites
  from public.my_academic_context(p_period_id) ctx
  join public.v_plan_courses v on v.school_id = ctx.school_id
  where v.cycle is null or v.cycle <= ctx.relative_cycle
  order by v.cycle nulls last, v.course_code
$$;

-- Enviar o reemplazar el sondeo de verano.
-- p_courses = [{ "course_id": "...", "priority": 1, "has_failed": false, "failed_count": 0,
--               "prerequisites": [{ "prerequisite_id": "...", "declared_approved": true }] }]
create or replace function public.submit_summer_survey(
  p_period_id uuid, p_declared_recent_credits int, p_courses jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_period  public.academic_periods;
  v_survey  uuid;
  v_course  jsonb;
  v_sel     uuid;
  v_ids     uuid[];
  v_missing text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión'; end if;
  if public.my_role() <> 'student' then raise exception 'Solo los estudiantes participan del sondeo'; end if;

  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if not public.survey_is_open(p_period_id) then raise exception 'El sondeo está cerrado'; end if;

  if jsonb_typeof(p_courses) <> 'array' or jsonb_array_length(p_courses) > v_period.max_courses_per_student then
    raise exception 'Puedes elegir como máximo % cursos', v_period.max_courses_per_student;
  end if;

  select array_agg((c ->> 'course_id')::uuid) into v_ids from jsonb_array_elements(p_courses) c;

  insert into public.summer_surveys (period_id, student_id, declared_recent_credits)
  values (p_period_id, v_uid, coalesce(p_declared_recent_credits, 0))
  on conflict (period_id, student_id) do update
    set declared_recent_credits = excluded.declared_recent_credits, updated_at = now()
  returning id into v_survey;

  -- Validar cada curso contra el plan y el ciclo relativo (ya con los créditos declarados)
  for v_course in select * from jsonb_array_elements(p_courses) loop
    if not exists (select 1 from public.my_eligible_courses(p_period_id) e
                   where e.course_id = (v_course ->> 'course_id')::uuid) then
      raise exception 'El curso % no está disponible para tu ciclo o plan',
        (select code from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;

    -- Todos los prerrequisitos deben estar declarados como aprobados
    select string_agg(p.code, ', ') into v_missing
    from public.v_plan_courses v
    cross join lateral jsonb_array_elements(v.prerequisites) pr
    join public.courses p on p.id = (pr ->> 'id')::uuid
    where v.course_id = (v_course ->> 'course_id')::uuid
      and v.school_id = (select school_id from public.my_academic_context(p_period_id))
      and not exists (
        select 1 from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d
        where (d ->> 'prerequisite_id')::uuid = p.id and (d ->> 'declared_approved')::boolean);
    if v_missing is not null then
      raise exception 'Para llevar % debes haber aprobado: %',
        (select code from public.courses where id = (v_course ->> 'course_id')::uuid), v_missing;
    end if;

    -- No se puede llevar un curso junto con su propio prerrequisito
    if exists (select 1 from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d
               where (d ->> 'prerequisite_id')::uuid = any (v_ids)) then
      raise exception 'No puedes llevar % junto con su prerrequisito',
        (select code from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;
  end loop;

  -- Reemplazar la selección (los contadores de demanda se ajustan solos)
  delete from public.summer_selections where survey_id = v_survey and not (course_id = any (coalesce(v_ids, '{}')));
  -- Liberar prioridades para reordenar sin chocar con la restricción única
  update public.summer_selections set priority = -priority where survey_id = v_survey;

  for v_course in select * from jsonb_array_elements(p_courses) loop
    insert into public.summer_selections (survey_id, course_id, priority, has_failed, failed_count)
    values (v_survey, (v_course ->> 'course_id')::uuid, (v_course ->> 'priority')::smallint,
            coalesce((v_course ->> 'has_failed')::boolean, false),
            coalesce((v_course ->> 'failed_count')::smallint, 0))
    on conflict (survey_id, course_id) do update
      set priority = excluded.priority, has_failed = excluded.has_failed, failed_count = excluded.failed_count
    returning id into v_sel;

    delete from public.summer_selection_prereqs where selection_id = v_sel;
    insert into public.summer_selection_prereqs (selection_id, prerequisite_id, declared_approved)
    select v_sel, (d ->> 'prerequisite_id')::uuid, (d ->> 'declared_approved')::boolean
    from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d;
  end loop;

  return v_survey;
end $$;

-- Retirarse del sondeo por completo (hasta el cierre)
create or replace function public.withdraw_summer_survey(p_period_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.survey_is_open(p_period_id) then raise exception 'El sondeo está cerrado'; end if;
  -- Primero las selecciones (para que el contador de demanda baje), luego el sondeo
  delete from public.summer_selections
   where survey_id in (select id from public.summer_surveys where period_id = p_period_id and student_id = auth.uid());
  delete from public.summer_surveys where period_id = p_period_id and student_id = auth.uid();
end $$;

-- Proponer un cambio de horario (o apoyar uno igual que ya existe)
create or replace function public.submit_change_request(
  p_section_id uuid, p_request_type public.change_request_type, p_reason text,
  p_slot_id uuid default null, p_day smallint default null, p_start time default null,
  p_end time default null, p_classroom uuid default null, p_details text default null)
returns table (request_id uuid, supporters int, conflicts jsonb)
language plpgsql security definer set search_path = ''
as $$
declare
  v_sec public.sections;
  v_id  uuid;
  v_key text;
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

  insert into public.change_requests (period_id, student_id, section_id, slot_id, request_type,
    proposed_day, proposed_start, proposed_end, proposed_classroom, details, reason)
  values (v_sec.period_id, auth.uid(), p_section_id, p_slot_id, p_request_type,
    p_day, p_start, p_end, p_classroom, p_details, p_reason)
  on conflict (student_id, proposal_key) do update set reason = excluded.reason
  returning id, proposal_key into v_id, v_key;

  return query
  select v_id,
         (select count(*)::int from public.change_requests c
           where c.proposal_key = v_key and c.status in ('pendiente','en_revision','en_conflicto')),
         case when p_day is null then '[]'::jsonb else coalesce((
           select jsonb_agg(to_jsonb(x)) from public.slot_conflicts(
             v_sec.period_id, p_day, p_start, p_end, p_classroom, v_sec.teacher_id, v_sec.teacher_name,
             array[p_section_id]) x), '[]'::jsonb) end;
end $$;

-- ========================= DOCENTE ==================================

-- Resolver un grupo de solicitudes iguales (aprobar / rechazar / en revisión)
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

  if not (public.my_role() in ('dept_head','director','dean','admin')
          or exists (select 1 from public.sections where id = v_section and teacher_id = auth.uid())) then
    raise exception 'Solo el docente del curso o un directivo puede resolver';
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

-- Revisar cruces de una propuesta de horario (para mostrar alertas antes de enviarla)
create or replace function public.check_proposal(p_proposal_id uuid)
returns table (proposal_slot_id uuid, conflict_type text, course_code text, section_code text,
               day_of_week smallint, start_time time, end_time time, classroom_name text, teacher_name text)
language sql stable security definer set search_path = ''
as $$
  -- Choques con el horario vigente (ignorando las secciones que la propuesta reemplaza)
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
  -- Choques dentro de la misma propuesta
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
$$;

-- Mover una propuesta por la cadena de aprobación
-- acciones: enviar | aprobar | devolver (vuelve a borrador) | rechazar (final)
create or replace function public.transition_proposal(
  p_proposal_id uuid, p_action text, p_comment text default null)
returns public.schedule_proposals language plpgsql security definer set search_path = ''
as $$
declare
  v    public.schedule_proposals;
  r    public.user_role := public.my_role();
  prev public.proposal_status;
  nxt  public.proposal_status;
  ok   boolean;
begin
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  prev := v.status;

  -- ¿Le toca a este usuario actuar en esta etapa? (el admin siempre puede)
  ok := r = 'admin'
     or (prev = 'pendiente_jefe'     and r = 'dept_head' and v.department_id = public.my_department_id())
     or (prev = 'pendiente_director' and r = 'director'  and v.school_id = public.my_school_id())
     or (prev = 'pendiente_decano'   and r = 'dean');

  if p_action = 'enviar' then
    if v.teacher_id <> auth.uid() and r <> 'admin' then raise exception 'Solo el docente puede enviarla'; end if;
    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;
    if exists (select 1 from public.check_proposal(p_proposal_id) where conflict_type = 'aula_ocupada') then
      raise exception 'La propuesta tiene cruces de aula. Revísalos antes de enviarla';
    end if;
    nxt := 'pendiente_jefe';
  elsif p_action = 'aprobar' then
    if not ok then raise exception 'No te corresponde aprobar esta propuesta'; end if;
    nxt := case prev when 'pendiente_jefe' then 'pendiente_director'
                     when 'pendiente_director' then 'pendiente_decano'
                     when 'pendiente_decano' then 'aprobada' end;
    if nxt is null then raise exception 'La propuesta no está pendiente'; end if;
  elsif p_action = 'devolver' then
    if not ok then raise exception 'No te corresponde revisar esta propuesta'; end if;
    nxt := 'borrador';
  elsif p_action = 'rechazar' then
    if not ok then raise exception 'No te corresponde revisar esta propuesta'; end if;
    nxt := 'rechazada';
  else
    raise exception 'Acción no válida: %', p_action;
  end if;

  update public.schedule_proposals
     set status = nxt, updated_at = now(),
         submitted_at = case when p_action = 'enviar' then now() else submitted_at end,
         resolved_at  = case when nxt in ('aprobada','rechazada') then now() end
   where id = p_proposal_id returning * into v;

  insert into public.approval_log (proposal_id, actor_id, actor_role, action, from_status, to_status, comment)
  values (p_proposal_id, auth.uid(), r, p_action, prev, nxt, p_comment);

  -- Aplicar al horario vigente cuando se aprueba
  if nxt = 'aprobada' then
    delete from public.section_slots
     where section_id in (select distinct section_id from public.proposal_slots where proposal_id = p_proposal_id);
    insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category)
    select section_id, day_of_week, start_time, end_time, classroom_id, category
    from public.proposal_slots where proposal_id = p_proposal_id;

    -- Avisar a los alumnos que tienen guardada alguna sección afectada
    perform public.notify(
      array(select distinct ss.student_id from public.saved_schedule_sections sss
            join public.saved_schedules ss on ss.id = sss.saved_schedule_id
            where sss.section_id in (select section_id from public.proposal_slots where proposal_id = p_proposal_id)),
      'horario', 'Cambió el horario de uno de tus cursos', p_comment, '/horarios');
  end if;

  -- Avisar al docente y al siguiente revisor
  perform public.notify(array[v.teacher_id], 'propuesta',
    'Tu propuesta de horario: ' || replace(nxt::text, '_', ' '), p_comment, '/docente/propuestas');
  perform public.notify(array(
      select id from public.profiles where is_active and (
        (nxt = 'pendiente_jefe'     and role = 'dept_head' and department_id = v.department_id) or
        (nxt = 'pendiente_director' and role = 'director'  and school_id = v.school_id) or
        (nxt = 'pendiente_decano'   and role = 'dean'))),
    'propuesta', 'Tienes una propuesta de horario por revisar', null, '/aprobaciones');
  return v;
end $$;

-- Propuestas que esperan mi decisión
create or replace function public.proposals_waiting_for_me()
returns setof public.schedule_proposals language sql stable security definer set search_path = ''
as $$
  select * from public.schedule_proposals p
  where (public.my_role() = 'admin' and p.status in ('pendiente_jefe','pendiente_director','pendiente_decano'))
     or (p.status = 'pendiente_jefe'     and public.my_role() = 'dept_head' and p.department_id = public.my_department_id())
     or (p.status = 'pendiente_director' and public.my_role() = 'director'  and p.school_id = public.my_school_id())
     or (p.status = 'pendiente_decano'   and public.my_role() = 'dean')
  order by p.submitted_at
$$;

-- Completar jefe/director automáticamente al crear una propuesta
create or replace function public.fill_proposal_scope()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select coalesce(new.department_id, department_id), coalesce(new.school_id, school_id)
    into new.department_id, new.school_id
  from public.profiles where id = new.teacher_id;
  return new;
end $$;
create trigger schedule_proposals_scope before insert on public.schedule_proposals
  for each row execute function public.fill_proposal_scope();

-- ===================== Permisos de ejecución ========================
-- Las funciones internas no se exponen por la API.
revoke execute on function public.audit_row()               from public, anon, authenticated;
revoke execute on function public.bump_summer_demand()      from public, anon, authenticated;
revoke execute on function public.notify_summer_minimum()   from public, anon, authenticated;
revoke execute on function public.handle_new_user()         from public, anon, authenticated;
revoke execute on function public.log_period_state()        from public, anon, authenticated;
revoke execute on function public.fill_proposal_scope()     from public, anon, authenticated;
-- Nada se ejecuta sin sesión: se quita a PUBLIC/anon y se da solo a usuarios con sesión.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
             and p.proname not in ('audit_row','bump_summer_demand','notify_summer_minimum','handle_new_user',
                                   'log_period_state','fill_proposal_scope','notify','set_change_request_key','touch_updated_at') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
-- Para el futuro: funciones nuevas no quedan abiertas a anon por defecto
alter default privileges in schema public revoke execute on functions from public, anon;
