-- =====================================================================
-- SICHA · 12 · En verano no hay solicitudes de cambio de horario y el
--             docente arma su horario desde cero.
-- (Las solicitudes y el horario de partida son solo del ciclo regular;
--  en verano el horario se arma desde cero.)
-- =====================================================================
create or replace function public.block_summer_change_requests()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select type from public.academic_periods where id = new.period_id) = 'verano' then
    raise exception 'En el ciclo de verano no se piden cambios de horario';
  end if;
  return new;
end $$;

drop trigger if exists change_requests_no_summer on public.change_requests;
create trigger change_requests_no_summer
  before insert on public.change_requests
  for each row execute function public.block_summer_change_requests();

-- ---------- Borrador de propuesta: en verano, desde cero ----------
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
  where s.teacher_id = v_uid and s.period_id <> p_period_id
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
