-- =====================================================================
-- SICHA · Piezas que necesita la web
--   v_published_sections   secciones con sus bloques (armado de horario)
--   remove_summer_selection quitar un curso del sondeo sin rehacerlo
--   save_student_schedule   guardar el horario predeterminado del alumno
--   create_proposal_draft   el docente parte de su último horario
--   replace_proposal_slots  guardar los bloques de un borrador
--   bucket "exams"          archivos del banco de exámenes
-- =====================================================================

-- ---------- Secciones con bloques ----------
create or replace view public.v_published_sections with (security_invoker = true) as
select
  s.period_id,
  s.id          as section_id,
  s.code        as section_code,
  s.capacity,
  s.teacher_id,
  s.teacher_name,
  s.course_id,
  c.code        as course_code,
  c.name        as course_name,
  c.credits,
  (select min(pc.cycle)
     from public.plan_courses pc
     join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
    where pc.course_id = c.id
      and (public.my_school_id() is null or sp.school_id = public.my_school_id())) as cycle,
  coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', ss.id, 'day_of_week', ss.day_of_week,
             'start_time', ss.start_time, 'end_time', ss.end_time,
             'category', ss.category, 'classroom_id', ss.classroom_id,
             'classroom_name', cr.name,
             'teacher_name', coalesce(ss.teacher_name, s.teacher_name))
           order by ss.day_of_week, ss.start_time)
    from public.section_slots ss
    left join public.classrooms cr on cr.id = ss.classroom_id
    where ss.section_id = s.id), '[]'::jsonb) as slots
from public.sections s
join public.courses c on c.id = s.course_id
where s.is_open;

grant select on public.v_published_sections to authenticated;

-- ---------- Quitar un curso del sondeo ----------
create or replace function public.remove_summer_selection(p_period_id uuid, p_course_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.survey_is_open(p_period_id) then raise exception 'El sondeo está cerrado'; end if;
  delete from public.summer_selections
   where course_id = p_course_id
     and survey_id in (select id from public.summer_surveys
                       where period_id = p_period_id and student_id = auth.uid());
end $$;

-- ---------- Horario guardado del alumno ----------
create or replace function public.save_student_schedule(p_period_id uuid, p_section_ids uuid[])
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if exists (select 1 from unnest(p_section_ids) x
             where not exists (select 1 from public.sections s where s.id = x and s.period_id = p_period_id)) then
    raise exception 'Hay secciones que no pertenecen a este periodo';
  end if;

  select id into v_id from public.saved_schedules
   where student_id = auth.uid() and period_id = p_period_id and is_default;
  if v_id is null then
    insert into public.saved_schedules (student_id, period_id, is_default)
    values (auth.uid(), p_period_id, true) returning id into v_id;
  else
    update public.saved_schedules set updated_at = now() where id = v_id;
  end if;

  delete from public.saved_schedule_sections where saved_schedule_id = v_id;
  insert into public.saved_schedule_sections (saved_schedule_id, section_id)
  select v_id, x from unnest(p_section_ids) x;
  return v_id;
end $$;

-- ---------- Borrador del docente a partir de su último horario ----------
-- Si el docente aún no tiene secciones en el periodo, se crean con los mismos
-- cursos y códigos de su periodo anterior. Los bloques se copian como punto
-- de partida para que el docente solo edite lo que cambia.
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

-- ---------- Guardar los bloques de un borrador ----------
create or replace function public.replace_proposal_slots(p_proposal_id uuid, p_slots jsonb)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not exists (select 1 from public.schedule_proposals
                 where id = p_proposal_id and teacher_id = auth.uid() and status = 'borrador') then
    raise exception 'Solo puedes editar tus propuestas en borrador';
  end if;
  delete from public.proposal_slots where proposal_id = p_proposal_id;
  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category)
  select p_proposal_id, (x ->> 'section_id')::uuid, (x ->> 'day_of_week')::smallint,
         (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'classroom_id', '')::uuid, (x ->> 'category')::public.slot_category
  from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x;
  update public.schedule_proposals set updated_at = now() where id = p_proposal_id;
end $$;

revoke execute on function public.remove_summer_selection(uuid, uuid)  from public, anon;
revoke execute on function public.save_student_schedule(uuid, uuid[])  from public, anon;
revoke execute on function public.create_proposal_draft(uuid)          from public, anon;
revoke execute on function public.replace_proposal_slots(uuid, jsonb)  from public, anon;
grant execute on function public.remove_summer_selection(uuid, uuid)  to authenticated;
grant execute on function public.save_student_schedule(uuid, uuid[])  to authenticated;
grant execute on function public.create_proposal_draft(uuid)          to authenticated;
grant execute on function public.replace_proposal_slots(uuid, jsonb)  to authenticated;

-- ---------- Archivos del banco de exámenes ----------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('exams', 'exams', false)
    on conflict (id) do nothing;

    if not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'exams_read') then
      create policy exams_read on storage.objects for select to authenticated
        using (bucket_id = 'exams');
      create policy exams_write on storage.objects for insert to authenticated
        with check (bucket_id = 'exams' and (select public.my_role()) in ('dept_head','director','dean','admin'));
      create policy exams_delete on storage.objects for delete to authenticated
        using (bucket_id = 'exams' and (select public.my_role()) in ('dept_head','director','dean','admin'));
    end if;
  end if;
end $$;
