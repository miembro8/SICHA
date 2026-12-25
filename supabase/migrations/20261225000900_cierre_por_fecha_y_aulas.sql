-- SICHA · Verano (Helfer, 25 dic)
-- 1. Al llegar la fecha de cierre, los sondeos 1 y 2 pasan solos a «cerrado». Sin fecha, los cierra el admin.
--    El recuento sigue siendo manual, porque no se deshace.
-- 2. Dos docentes no pueden usar la misma aula a la misma hora: bloquea contra horarios compartidos
--    y advierte contra borradores, igual que el cruce del mismo ciclo.

-- ---------- 1. Cierre por fecha ----------
create or replace function public.close_due_surveys()
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v   public.academic_periods;
  n   int := 0;
begin
  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active
       and ((state::text = 'sondeo_abierto' and survey_closes_at <= now())
         or (state::text = 'confirmacion_final' and confirmation_closes_at <= now()))
     for update skip locked
  loop
    update public.academic_periods
       set state = case v.state::text when 'sondeo_abierto' then 'sondeo_cerrado' else 'sondeo_2_cerrado' end::public.period_state
     where id = v.id;
    update public.period_state_history set comment = 'Cierre automático: llegó la fecha'
     where id = (select max(id) from public.period_state_history where period_id = v.id);
    if v.state::text = 'sondeo_abierto' then
      perform public.notify(array(select id from public.profiles where role = 'student' and is_active),
        'sondeo', v.name || ': sondeo cerrado', 'El sondeo cerró. Ya no se aceptan cambios.', '/verano');
    else
      perform public.notify(array(select student_id from public.summer_surveys where period_id = v.id),
        'sondeo', v.name || ': sondeo 2 cerrado',
        'El sondeo 2 cerró. Ya no se aceptan cambios; pronto sabrás qué cursos se abren.', '/verano');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.close_due_surveys() from public, anon, authenticated;

-- Cada minuto. Fuera de Supabase (sin pg_cron) la función queda lista, pero nadie la llama.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('cerrar-sondeos', '* * * * *', 'select public.close_due_surveys()');
    perform cron.schedule('limpiar-registro-cron', '15 8 * * *',
      $q$delete from cron.job_run_details where end_time < now() - interval '7 days'$q$);
  end if;
end $$;

-- ---------- La etapa nueva en las funciones que miran la etapa; el resto de cada una queda igual ----------
do $$
declare
  r     record;
  v_old text;
  v_new text;
begin
  for r in select * from (values
    ('set_period_state', $q$and prev = 'confirmacion_final'$q$, $q$and prev in ('confirmacion_final', 'sondeo_2_cerrado')$q$),
    ('set_period_state',
     $q$('sondeo_abierto', 'sondeo_cerrado', 'cursos_confirmados', 'horario_publicado')$q$,
     $q$('sondeo_abierto', 'sondeo_cerrado', 'sondeo_2_cerrado', 'cursos_confirmados', 'horario_publicado')$q$),
    ('set_period_state',
     $q$p_state::text in ('cursos_confirmados', 'horario_publicado')$q$,
     $q$p_state::text in ('sondeo_2_cerrado', 'cursos_confirmados', 'horario_publicado')$q$),
    ('set_period_state',
     $q$when 'cursos_confirmados' then 'Revisa$q$,
     $q$when 'sondeo_2_cerrado' then 'El sondeo 2 cerró. Ya no se aceptan cambios; pronto sabrás qué cursos se abren.'
        when 'cursos_confirmados' then 'Revisa$q$),
    ('set_period_state',
     $q$prev := v.state::text;$q$,
     $q$prev := v.state::text;

  -- Con la fecha ya vencida se cerraría otra vez al minuto
  if v.type = 'verano' and prev is distinct from p_state::text
     and ((p_state::text = 'sondeo_abierto' and v.survey_closes_at <= now())
       or (p_state::text = 'confirmacion_final' and v.confirmation_closes_at <= now())) then
    raise exception 'La fecha de cierre de ese sondeo ya pasó. Cámbiala o bórrala antes de abrirlo.';
  end if;$q$),
    ('share_summer_proposal', $q$'confirmacion_final', 'cursos_confirmados')$q$, $q$'confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')$q$),
    ('replace_proposal_slots', $q$'confirmacion_final', 'cursos_confirmados')$q$, $q$'confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')$q$),
    ('summer_round2_options', $q$'confirmacion_final', 'cursos_confirmados')$q$, $q$'confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')$q$)
  ) t(f, a, b) loop
    v_old := pg_get_functiondef(('public.' || r.f)::regproc);
    v_new := replace(v_old, r.a, r.b);
    if v_new = v_old then raise exception 'No se encontró el texto por cambiar en %: %', r.f, r.a; end if;
    execute v_new;
  end loop;
end $$;

-- ---------- 2. Aula ocupada por otro docente en verano ----------
create or replace function public.summer_room_clashes(p_proposal_id uuid)
returns table (severity text, my_course text, other_course text, day_of_week smallint,
               start_time time, end_time time, message text)
language sql stable security definer set search_path = ''
as $$
  with p as (
    select * from public.schedule_proposals where id = p_proposal_id
  ),
  -- el horario más reciente de cada uno de los otros docentes
  latest as (
    select distinct on (o.teacher_id) o.*
    from public.schedule_proposals o join p on o.period_id = p.period_id
    where o.status <> 'rechazada' and o.teacher_id <> p.teacher_id
    order by o.teacher_id, o.version desc
  )
  select distinct
    case when l.status <> 'borrador' or l.shared_at is not null then 'regla' else 'regla_borrador' end,
    cm.code, co.code, m.day_of_week, greatest(m.start_time, o.start_time), least(m.end_time, o.end_time),
    case when l.status <> 'borrador' or l.shared_at is not null
      then format('El aula %s ya está ocupada a esa hora por %s (%s). Elige otra aula u otra hora.',
                  cr.name, public.pretty_course_name(co.name), so.teacher_name)
      else format('%s también puso el aula %s a esa hora, para %s, y todavía no comparte su horario.',
                  so.teacher_name, cr.name, public.pretty_course_name(co.name)) end
  from p
  join public.proposal_slots m on m.proposal_id = p.id
  join public.sections sm on sm.id = m.section_id and sm.is_open
  join public.courses cm on cm.id = sm.course_id
  join latest l on true
  join public.proposal_slots o on o.proposal_id = l.id
       and o.classroom_id = m.classroom_id and o.day_of_week = m.day_of_week
       and public.timerange(o.start_time, o.end_time) && public.timerange(m.start_time, m.end_time)
  join public.sections so on so.id = o.section_id and so.is_open
  join public.courses co on co.id = so.course_id
  join public.classrooms cr on cr.id = m.classroom_id
$$;
revoke execute on function public.summer_room_clashes(uuid) from public, anon, authenticated;

-- Se suma a las reglas que ya revisan guardar, compartir y enviar
do $$
declare
  v_old text := pg_get_functiondef('public.summer_check_internal'::regproc);
  v_new text;
begin
  v_new := replace(v_old, '  where cyc is not null or shared > 0', '  where cyc is not null or shared > 0
  union all
  select severity, my_course, other_course, null, day_of_week, start_time, end_time, 0, message
  from public.summer_room_clashes(p_proposal_id)');
  if v_new = v_old then raise exception 'No se encontró el final de summer_check_internal'; end if;
  execute v_new;
end $$;
