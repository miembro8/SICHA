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

-- ---------- Abrir / descartar un curso de verano y asignar docente ----------
-- El admin decide en «Verano: demanda». Al abrir, se crean las secciones
-- (A, B, ...) del periodo de verano con el docente asignado; el docente
-- luego arma el horario desde cero en «Mi propuesta».
create or replace function public.decide_summer_course(
  p_period_id uuid, p_course_id uuid, p_open boolean,
  p_sections int default 1, p_teacher_id uuid default null,
  p_min int default null, p_capacity int default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_period public.academic_periods;
  v_cap    int;
  i        int;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;

  if not p_open then
    insert into public.summer_course_settings (period_id, course_id, status, sections_opened, updated_by)
    values (p_period_id, p_course_id, 'descartado', null, auth.uid())
    on conflict (period_id, course_id) do update
      set status = 'descartado', sections_opened = null, updated_by = auth.uid(), updated_at = now();
    update public.sections set is_open = false where period_id = p_period_id and course_id = p_course_id;
    return;
  end if;

  if p_teacher_id is null then raise exception 'Elige el docente que dictará el curso'; end if;
  if not exists (select 1 from public.profiles where id = p_teacher_id and is_active
                 and role in ('teacher','dept_head','director','dean')) then
    raise exception 'El usuario elegido no es docente';
  end if;
  if coalesce(p_sections, 0) < 1 or p_sections > 10 then raise exception 'Número de secciones no válido'; end if;

  v_cap := coalesce(p_capacity,
                    (select section_capacity from public.summer_course_settings
                      where period_id = p_period_id and course_id = p_course_id),
                    v_period.default_section_capacity);

  insert into public.summer_course_settings (period_id, course_id, min_interested, section_capacity,
                                             status, sections_opened, updated_by)
  values (p_period_id, p_course_id, p_min, v_cap, 'confirmado', p_sections, auth.uid())
  on conflict (period_id, course_id) do update
    set min_interested = coalesce(excluded.min_interested, public.summer_course_settings.min_interested),
        section_capacity = excluded.section_capacity,
        status = 'confirmado', sections_opened = excluded.sections_opened,
        updated_by = auth.uid(), updated_at = now();

  for i in 1 .. p_sections loop
    insert into public.sections (period_id, course_id, code, teacher_id, teacher_name, capacity, is_open)
    values (p_period_id, p_course_id, chr(64 + i), p_teacher_id,
            (select full_name from public.profiles where id = p_teacher_id), v_cap, true)
    on conflict (period_id, course_id, code) do update
      set teacher_id = excluded.teacher_id, teacher_name = excluded.teacher_name,
          capacity = excluded.capacity, is_open = true;
  end loop;
  -- Secciones sobrantes (si antes se abrieron más)
  update public.sections set is_open = false
   where period_id = p_period_id and course_id = p_course_id and ascii(code) > 64 + p_sections;

  perform public.notify(array[p_teacher_id], 'sistema', 'Te asignaron un curso de verano',
    (select code || ' ' || name from public.courses where id = p_course_id)
      || ': arma su horario en «Mi propuesta».', '/docente/horario');
end $$;
revoke execute on function public.decide_summer_course(uuid, uuid, boolean, int, uuid, int, int) from public, anon;
grant execute on function public.decide_summer_course(uuid, uuid, boolean, int, uuid, int, int) to authenticated;
