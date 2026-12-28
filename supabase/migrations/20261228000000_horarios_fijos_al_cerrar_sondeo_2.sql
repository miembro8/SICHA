-- Verano (Helfer, 27 dic): lo que la secretaría comparte ya es el horario definitivo.
--   * Se quita «Enviar horario final» en verano. Al aplicar la decisión final, SICHA lo toma solo.
--   * Desde el sondeo 2 un horario compartido solo cambia si el admin lo devuelve; cerrado el sondeo 2, ya no se devuelve.
--   * Si al cierre falta el horario de un curso, la secretaría completa solo ese; los demás no se tocan.
--   * SICHA avisa al admin y a la secretaría qué cursos no tienen horario, un día antes del cierre y al cerrar.
-- El ciclo regular no cambia.

alter table public.academic_periods add column schedule_warned_for timestamptz;
comment on column public.academic_periods.schedule_warned_for is
  'Verano: cierre del sondeo 2 para el que ya se avisó que faltan horarios. Si la fecha cambia, se avisa otra vez.';

-- ---------- Qué cursos abiertos tienen horario ----------
-- Interna, sin revisar el rol: la usan el minutero y los avisos
create function public.summer_missing_schedules(p_period_id uuid)
returns table (course_name text, teacher_name text, returned boolean)
language sql stable security definer set search_path to '' as $$
  select distinct public.pretty_course_name(c.name), s.teacher_name, public.summer_section_status(s.id) = 'en_revision'
    from public.sections s
    join public.courses c on c.id = s.course_id
    join public.summer_course_settings scs
      on scs.period_id = s.period_id and scs.course_id = s.course_id and scs.status = 'confirmado'
   where s.period_id = p_period_id and s.is_open and public.summer_section_status(s.id) <> 'publicado'
   order by 1, 2
$$;
revoke all on function public.summer_missing_schedules(uuid) from public, anon, authenticated;

create function public.summer_schedule_status(p_period_id uuid)
returns table (course_id uuid, course_name text, teacher_name text, status text)
language sql stable security definer set search_path to '' as $$
  select distinct c.id, public.pretty_course_name(c.name), s.teacher_name, public.summer_section_status(s.id)
    from public.sections s
    join public.courses c on c.id = s.course_id
    join public.summer_course_settings scs
      on scs.period_id = s.period_id and scs.course_id = s.course_id and scs.status = 'confirmado'
   where public.can_schedule() and s.period_id = p_period_id and s.is_open
   order by 2, 3
$$;
revoke all on function public.summer_schedule_status(uuid) from public, anon;
grant execute on function public.summer_schedule_status(uuid) to authenticated;

-- ---------- Tomar lo compartido como horario final ----------
create or replace function public.summer_guard_submit() returns trigger
language plpgsql security definer set search_path to '' as $$
declare per public.academic_periods;
begin
  if not (old.status = 'borrador' and new.status = 'aprobada') then return new; end if;
  select * into per from public.academic_periods where id = new.period_id;
  if per.type <> 'verano' then return new; end if;
  if per.state::text <> 'cursos_confirmados' then
    raise exception 'En verano los horarios quedan como finales al aplicar la decisión final de cursos';
  end if;
  if new.shared_at is null then raise exception 'Primero comparte el horario con los alumnos'; end if;
  return new;
end $$;

-- Los cruces ya se revisaron al compartir: aquí solo se copia lo que los alumnos vieron
create function public.summer_finalize_schedules(p_period_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare v record;
begin
  delete from public.proposal_slots ps
   using public.schedule_proposals p, public.sections s
   where p.id = ps.proposal_id and s.id = ps.section_id
     and p.period_id = p_period_id and p.status = 'borrador' and p.shared_at is not null
     and (not s.is_open or s.teacher_name is distinct from p.teacher_name);

  for v in
    select p.id from public.schedule_proposals p
     where p.period_id = p_period_id and p.status = 'borrador' and p.shared_at is not null
       and exists (select 1 from public.proposal_slots ps where ps.proposal_id = p.id)
     for update
  loop
    update public.schedule_proposals
       set status = 'aprobada', submitted_at = now(), resolved_at = now(), updated_at = now()
     where id = v.id;
    insert into public.approval_log (proposal_id, actor_id, actor_role, action, from_status, to_status, comment)
    values (v.id, auth.uid(), public.my_role(), 'enviar', 'borrador', 'aprobada', 'Quedó como horario final al aplicar la decisión final de cursos');
    delete from public.section_slots
     where section_id in (select section_id from public.proposal_slots where proposal_id = v.id);
    insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name)
    select section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name
      from public.proposal_slots where proposal_id = v.id;
  end loop;
end $$;
revoke all on function public.summer_finalize_schedules(uuid) from public, anon, authenticated;

-- ---------- Completar solo los cursos que faltan ----------
-- El docente ya tiene un horario compartido y se le abrió otro curso: se agrega sin tocar ni ocultar los demás.
-- p_slots trae únicamente los bloques de los cursos sin horario.
create function public.complete_summer_schedule(p_proposal_id uuid, p_slots jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare
  v       public.schedule_proposals;
  per     public.academic_periods;
  missing uuid[];
begin
  if not public.can_schedule() then raise exception 'Solo la secretaría arma los horarios'; end if;
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  select * into per from public.academic_periods where id = v.period_id;
  if per.type <> 'verano' or per.state::text not in ('confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados') then
    raise exception 'Ahora no se puede completar el horario';
  end if;
  if not (v.status = 'aprobada' or (v.status = 'borrador' and v.shared_at is not null)) then
    raise exception 'Este horario todavía no se comparte: edítalo y compártelo completo';
  end if;

  select array_agg(s.id) into missing from public.sections s
   where s.period_id = v.period_id and s.teacher_name = v.teacher_name and s.is_open
     and not exists (select 1 from public.proposal_slots ps where ps.proposal_id = v.id and ps.section_id = s.id);
  if missing is null then raise exception 'A este docente no le falta el horario de ningún curso'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x
              where (x ->> 'section_id')::uuid <> all (missing)) then
    raise exception 'Los demás horarios ya quedaron fijos: solo se completan los cursos que faltan';
  end if;

  insert into public.proposal_slots (proposal_id, section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name)
  select v.id, (x ->> 'section_id')::uuid, (x ->> 'day_of_week')::smallint,
         (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'classroom_id', '')::uuid, (x ->> 'category')::public.slot_category, nullif(x ->> 'teacher_name', '')
    from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x;

  if v.status = 'aprobada' then
    update public.schedule_proposals set status = 'borrador', resolved_at = null, updated_at = now() where id = v.id;
  end if;
  -- Revisa que no falte ninguno ni haya cruces; si algo falla, no se guarda nada y lo compartido sigue igual
  perform public.share_summer_proposal(v.id);
end $$;
revoke all on function public.complete_summer_schedule(uuid, jsonb) from public, anon;
grant execute on function public.complete_summer_schedule(uuid, jsonb) to authenticated;

-- ---------- Cambios puntuales en funciones que ya existen ----------
do $do$
declare def text; r record;
begin
  for r in select * from (values
    -- Un horario compartido no se edita, aunque falte otro curso: para eso está complete_summer_schedule
    ('replace_proposal_slots', $a$
               and ap.state::text in ('confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')
               and not exists (select 1 from public.sections s
                               where s.period_id = p.period_id and s.teacher_name = p.teacher_name and s.is_open
                                 and not exists (select 1 from public.proposal_slots ps
                                                 where ps.proposal_id = p.id and ps.section_id = s.id))) then
    raise exception 'Los alumnos ya ven este horario. Si necesitas cambiarlo, pide al administrador que lo devuelva.';$a$, $b$
               and ap.state::text in ('confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')) then
    raise exception 'Los alumnos ya ven este horario y es el definitivo. Solo cambia si el administrador lo devuelve antes de que cierre el sondeo 2.';$b$),
    -- Compartido después de la decisión final: queda como final en el momento
    ('share_summer_proposal', $a$   where id = v.id returning * into v;
  return v;$a$, $b$   where id = v.id returning * into v;
  if per.state::text = 'cursos_confirmados' then
    perform public.summer_finalize_schedules(v.period_id);
    select * into v from public.schedule_proposals where id = v.id;
  end if;
  return v;$b$),
    ('transition_proposal', $a$    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;$a$,
     $b$    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;
    if (select type from public.academic_periods where id = v.period_id) = 'verano' then
      raise exception 'En verano no se envía: el horario que compartes ya es el definitivo';
    end if;$b$),
    ('transition_proposal', $a$    if prev <> 'aprobada' then raise exception 'Solo se devuelve un horario enviado'; end if;$a$,
     $b$    if prev <> 'aprobada' then raise exception 'Solo se devuelve un horario enviado'; end if;
    if exists (select 1 from public.academic_periods where id = v.period_id and type = 'verano'
                and state::text not in ('cursos_en_evaluacion', 'confirmacion_final')) then
      raise exception 'El sondeo 2 ya cerró y los horarios quedaron fijos: ya no se devuelven';
    end if;$b$),
    ('return_summer_schedule', $a$    raise exception 'Solo se devuelve un horario que los alumnos ya ven';
  end if;$a$, $b$    raise exception 'Solo se devuelve un horario que los alumnos ya ven';
  end if;
  if (select state::text from public.academic_periods where id = v.period_id) not in ('cursos_en_evaluacion', 'confirmacion_final') then
    raise exception 'El sondeo 2 ya cerró y los horarios quedaron fijos: ya no se devuelven';
  end if;$b$),
    -- Devuelto tras volver a una etapa anterior: tampoco se muestra el horario viejo
    ('my_summer_plan', $a$(select state::text from public.academic_periods where id = p_period_id) = 'cursos_confirmados')$a$,
     $b$(select state::text from public.academic_periods where id = p_period_id)
                   in ('cursos_en_evaluacion', 'confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados'))$b$),
    ('set_period_state', $a$r.name || ' se abre: ya puedes enviar su horario final',
          format('Quedaron %s alumnos en el sondeo 2.', r.n)$a$, $b$r.name || ' se abre',
          format('Quedaron %s alumnos en el sondeo 2. El horario que compartiste ya es el definitivo.', r.n)$b$),
    ('set_period_state', $a$    end loop;
  end if;

  if p_state::text = 'confirmacion_final' then$a$, $b$    end loop;
    -- Lo que los alumnos vieron en el sondeo 2 queda como horario final
    perform public.summer_finalize_schedules(p_period_id);
  end if;

  if p_state::text = 'confirmacion_final' then$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> 1 then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 80);
    end if;
    execute replace(def, r.antes, r.despues);
  end loop;
end $do$;

-- ---------- Avisos de cursos sin horario ----------
create function public.summer_notify_missing(p_period_id uuid, p_title text, p_admin_tail text, p_secretary_tail text) returns boolean
language plpgsql security definer set search_path to '' as $$
declare v_list text;
begin
  select string_agg(format('%s (%s)', course_name, coalesce(public.pretty_course_name(teacher_name), 'sin docente')), ', ') into v_list
    from public.summer_missing_schedules(p_period_id);
  if v_list is null then return false; end if;
  perform public.notify(array(select id from public.profiles where role = 'admin' and is_active), 'propuesta',
                        p_title, v_list || '. ' || p_admin_tail, '/admin/periodos');
  perform public.notify(public.secretary_ids(), 'propuesta', p_title, v_list || '. ' || p_secretary_tail, '/secretaria/horarios');
  return true;
end $$;
revoke all on function public.summer_notify_missing(uuid, text, text, text) from public, anon, authenticated;

-- Un día antes del cierre, una sola vez por fecha
create function public.summer_warn_missing_schedules() returns int
language plpgsql security definer set search_path to '' as $$
declare v public.academic_periods; n int := 0;
begin
  if public.maintenance_on() then return 0; end if;
  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active and state::text = 'confirmacion_final'
       and confirmation_closes_at > now() and confirmation_closes_at <= now() + interval '1 day'
       and schedule_warned_for is distinct from confirmation_closes_at
     for update skip locked
  loop
    if public.summer_notify_missing(v.id,
         'Faltan horarios y el sondeo 2 cierra el ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'),
         'Al cerrar, los horarios compartidos quedan fijos.',
         'Compártelos antes del cierre: los alumnos deciden con ese horario.') then
      update public.academic_periods set schedule_warned_for = confirmation_closes_at where id = v.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.summer_warn_missing_schedules() from public, anon, authenticated;

-- Al cerrar, por fecha o a mano
create function public.summer_closed_missing_schedules() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  perform public.summer_notify_missing(new.id, 'El sondeo 2 cerró y faltan horarios',
    'La secretaría puede completar solo esos. Hasta entonces no podrás aplicar la decisión final, salvo que los descartes.',
    'Completa solo esos: los demás ya quedaron fijos.');
  return null;
end $$;
revoke all on function public.summer_closed_missing_schedules() from public, anon, authenticated;
create trigger academic_periods_missing_schedules
  after update of state on public.academic_periods
  for each row
  when (new.type = 'verano' and old.state = 'confirmacion_final' and new.state = 'sondeo_2_cerrado')
  execute function public.summer_closed_missing_schedules();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('avisar-horarios-faltantes', '*/5 * * * *', 'select public.summer_warn_missing_schedules()');
  end if;
end $$;

-- Un verano que ya estuviera en «Decisión final aplicada» no debe quedarse esperando un envío que ya no existe
select public.summer_finalize_schedules(id) from public.academic_periods
 where type = 'verano' and state::text = 'cursos_confirmados';
