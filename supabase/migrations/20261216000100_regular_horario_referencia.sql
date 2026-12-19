-- =====================================================================
-- SICHA · Ciclo regular: horario de referencia visible desde el inicio
--   * Al pasar un periodo regular a «Horarios en elaboración», si aún no
--     tiene secciones, se copian todas las secciones y bloques del último
--     periodo REGULAR. Así el alumno ve el horario de referencia y pide
--     cambios sobre él; el docente parte de ese mismo horario.
--   * «Mi propuesta» en regular parte solo de un periodo regular anterior
--     (antes podía copiar cursos de un verano).
-- =====================================================================

create or replace function public.prev_regular_period(p_period_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select ap.id from public.academic_periods ap
  where ap.type = 'regular' and ap.id <> p_period_id
    and exists (select 1 from public.sections s where s.period_id = ap.id)
    and ap.code < (select code from public.academic_periods where id = p_period_id)
  order by ap.code desc limit 1
$$;
revoke all on function public.prev_regular_period(uuid) from public, anon, authenticated;

create or replace function public.copy_reference_schedule()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_prev uuid;
begin
  if new.type <> 'regular' or new.state <> 'horarios_en_elaboracion'
     or old.state = new.state then
    return new;
  end if;
  if exists (select 1 from public.sections where period_id = new.id) then return new; end if;
  v_prev := public.prev_regular_period(new.id);
  if v_prev is null then return new; end if;

  insert into public.sections (period_id, course_id, code, teacher_id, teacher_name, capacity, is_open)
  select new.id, s.course_id, s.code, s.teacher_id, s.teacher_name, s.capacity, s.is_open
  from public.sections s where s.period_id = v_prev
  on conflict (period_id, course_id, code) do nothing;

  insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id,
                                    category, teacher_id, teacher_name)
  select cur.id, ss.day_of_week, ss.start_time, ss.end_time, ss.classroom_id,
         ss.category, ss.teacher_id, ss.teacher_name
  from public.sections src
  join public.section_slots ss on ss.section_id = src.id
  join public.sections cur on cur.period_id = new.id and cur.course_id = src.course_id and cur.code = src.code
  where src.period_id = v_prev;
  return new;
end $$;
revoke all on function public.copy_reference_schedule() from public, anon, authenticated;

drop trigger if exists academic_periods_copy_reference on public.academic_periods;
create trigger academic_periods_copy_reference
  after update of state on public.academic_periods
  for each row execute function public.copy_reference_schedule();

-- ---------- «Mi propuesta»: partir solo de un periodo regular ----------
create or replace function public.create_proposal_draft(p_period_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_prev uuid;
  v_id   uuid;
begin
  if v_uid is null or coalesce(public.my_role()::text, '') not in ('teacher','dept_head','director','dean','admin') then
    raise exception 'Solo los docentes pueden crear propuestas';
  end if;

  select id into v_id from public.schedule_proposals
   where period_id = p_period_id and teacher_id = v_uid and status = 'borrador'
   order by created_at desc limit 1;
  if v_id is not null then return v_id; end if;

  -- Verano: se arma desde cero, sin copiar secciones ni bloques de otro periodo
  if (select type from public.academic_periods where id = p_period_id) = 'verano' then
    if not exists (select 1 from public.sections where period_id = p_period_id and teacher_id = v_uid) then
      raise exception 'Aún no tienes cursos de verano asignados.';
    end if;
    insert into public.schedule_proposals (period_id, teacher_id, status, version)
    values (p_period_id, v_uid, 'borrador',
            coalesce((select max(version) from public.schedule_proposals
                      where period_id = p_period_id and teacher_id = v_uid), 0) + 1)
    returning id into v_id;
    insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category)
    select v_id, ss.section_id, ss.day_of_week, ss.start_time, ss.end_time, ss.classroom_id, ss.category
    from public.section_slots ss
    join public.sections s on s.id = ss.section_id
    where s.period_id = p_period_id and s.teacher_id = v_uid;
    return v_id;
  end if;

  -- Periodo anterior más reciente donde el docente tuvo secciones
  select s.period_id into v_prev
  from public.sections s
  join public.academic_periods ap on ap.id = s.period_id
  where s.teacher_id = v_uid and s.period_id <> p_period_id and ap.type = 'regular'
  order by ap.code desc limit 1;

  if not exists (select 1 from public.sections where period_id = p_period_id and teacher_id = v_uid) then
    if v_prev is null then
      raise exception 'Aún no tienes cursos asignados. Pide al administrador que vincule tu nombre.';
    end if;
    insert into public.sections (period_id, course_id, code, teacher_id, teacher_name, capacity)
    select p_period_id, s.course_id, s.code, s.teacher_id, s.teacher_name, s.capacity
    from public.sections s
    where s.period_id = v_prev and s.teacher_id = v_uid
    on conflict (period_id, course_id, code) do nothing;
  end if;

  insert into public.schedule_proposals (period_id, teacher_id, status, version)
  values (p_period_id, v_uid, 'borrador',
          coalesce((select max(version) from public.schedule_proposals
                    where period_id = p_period_id and teacher_id = v_uid), 0) + 1)
  returning id into v_id;

  -- Punto de partida: bloques actuales del periodo, o los del periodo anterior
  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category)
  select v_id, cur.id, ss.day_of_week, ss.start_time, ss.end_time, ss.classroom_id, ss.category
  from public.sections cur
  join public.sections src
    on src.course_id = cur.course_id and src.code = cur.code
   and src.period_id = case when exists (select 1 from public.section_slots x where x.section_id = cur.id)
                            then p_period_id else v_prev end
  join public.section_slots ss on ss.section_id = src.id
  where cur.period_id = p_period_id and cur.teacher_id = v_uid;

  return v_id;
end $$;
