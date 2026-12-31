-- Los sondeos 1 y 2 los cierra solo el administrador, con su botón. `survey_closes_at` y
-- `confirmation_closes_at` quedan como fecha anunciada: los alumnos la ven y reciben un recordatorio.
-- El sondeo 2 no cierra si a un curso que se abre le falta docente, horario o precio, y el plazo para cambiar de curso
-- es una duración que empieza en ese momento. La confirmación final sigue con fecha y hora fijas.

comment on column public.academic_periods.survey_closes_at is
  'Verano: cuándo se anuncia que cierra el sondeo 1. No cierra nada: lo cierra el administrador';
comment on column public.academic_periods.confirmation_closes_at is
  'Verano: cuándo se anuncia que cierra el sondeo 2. No cierra nada: lo cierra el administrador';

alter table public.academic_periods add column schedule_warned_soon_for timestamptz;
comment on column public.academic_periods.schedule_warned_soon_for is
  'Fecha anunciada del sondeo 2 de la que ya se avisó, 30 minutos antes, lo que falta';

-- ---------- La fecha ya no cierra ----------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'cerrar-sondeos';
  end if;
end $$;
drop function public.close_due_surveys();

create or replace function public.survey_is_open(p_period_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select state = 'sondeo_abierto' from public.academic_periods where id = p_period_id), false)
$$;

create or replace function public.summer_round2_is_open(p_period_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select type = 'verano' and state::text = 'confirmacion_final'
                     from public.academic_periods where id = p_period_id), false)
$$;

-- ---------- Lo que falta para cerrar el sondeo 2 ----------
-- Docente, horario y precio de cada curso que llega a su mínimo o tiene carta. Uno que no llega o está descartado
-- no bloquea el cierre. `needs_schedule`: lo que falta es de la secretaría.
create function public.summer_closing_gaps(p_period_id uuid)
returns table (course_id uuid, course_name text, needs text, needs_schedule boolean)
language sql stable security definer set search_path = ''
as $$
  select c.id, public.pretty_course_name(c.name),
         concat_ws(', ',
           case when not t.has_teacher then 'docente' end,
           'horario de ' || t.pending,
           case when ap.hour_cost is null or scs.weekly_hours is null then 'precio' end),
         t.pending is not null
    from public.academic_periods ap
    join public.summer_demand_counts d on d.period_id = ap.id
    join public.courses c on c.id = d.course_id
    left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = c.id
    cross join lateral (
      select scs.status is not distinct from 'confirmado' and count(*) > 0
               and bool_and(s.teacher_name is not null or s.teacher_id is not null) as has_teacher,
             string_agg(distinct coalesce(public.pretty_course_name(s.teacher_name), pr.full_name), ' y ')
               filter (where scs.status = 'confirmado' and public.summer_section_status(s.id) <> 'publicado') as pending
        from public.sections s left join public.profiles pr on pr.id = s.teacher_id
       where s.period_id = ap.id and s.course_id = c.id and s.is_open
    ) t
   where ap.id = p_period_id and ap.type = 'verano' and scs.status is distinct from 'descartado'
     and d.interested >= case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, ap.default_min_interested) end
     and (not t.has_teacher or t.pending is not null or ap.hour_cost is null or scs.weekly_hours is null)
$$;
revoke execute on function public.summer_closing_gaps(uuid) from public, anon, authenticated;

-- La vista previa usa la misma regla: «falta_resolver» reemplaza a «falta_horario»
drop function public.summer_final_preview(uuid);
create function public.summer_final_preview(p_period_id uuid)
returns table (course_id uuid, course_name text, teachers text, interested integer, min_interested integer,
               outcome text, reason text, has_letter boolean, needs text)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select c.id, public.pretty_course_name(c.name) as name, scs.status::text as status, coalesce(d.interested, 0) as n,
           coalesce(scs.min_interested, ap.default_min_interested)::int as m, scs.letter_at is not null as letter,
           se.groups, se.teachers, g.needs
    from public.academic_periods ap
    cross join public.courses c
    left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = c.id
    left join public.summer_demand_counts d on d.period_id = ap.id and d.course_id = c.id
    left join public.summer_closing_gaps(p_period_id) g on g.course_id = c.id
    cross join lateral (
      select count(*) as groups, string_agg(distinct coalesce(s.teacher_name, pr.full_name), ', ') as teachers
      from public.sections s left join public.profiles pr on pr.id = s.teacher_id
      where s.period_id = ap.id and s.course_id = c.id and s.is_open
    ) se
    where ap.id = p_period_id and ap.type = 'verano' and public.is_admin()
      and (scs.status in ('confirmado', 'descartado') or d.interested > 0)
  )
  select id, name, teachers, n, m, x.outcome,
         case when x.outcome = 'falta_resolver' then
                case when n < m then 'Tiene carta' else 'Llega al mínimo' end || ', pero falta: ' || needs
              when x.outcome = 'se_abre' then
                case when n < m then 'Tiene docente, horario, precio y carta de los alumnos' else 'Tiene docente, horario, precio y llega al mínimo' end
              when status = 'descartado' then 'Lo descartaste'
              when status is distinct from 'confirmado' or groups = 0 then 'No llega al mínimo y no lo abriste'
              when letter then 'Tiene carta, pero no queda ningún alumno'
              else 'No llega al mínimo y no tiene carta' end,
         letter, needs
  from base
  cross join lateral (
    select case when needs is not null then 'falta_resolver'
                when status is distinct from 'confirmado' or groups = 0 or n < case when letter then 1 else m end then 'no_se_abre'
                else 'se_abre' end as outcome
  ) x
  order by case x.outcome when 'falta_resolver' then 0 when 'se_abre' then 1 else 2 end, n desc, name
$$;
revoke execute on function public.summer_final_preview(uuid) from public, anon;
grant execute on function public.summer_final_preview(uuid) to authenticated;

-- Ya no puede cerrar con algo pendiente
drop trigger academic_periods_missing_schedules on public.academic_periods;
drop function public.summer_closed_missing_schedules();
drop function public.summer_notify_missing(uuid, text, text, text);
drop function public.summer_missing_schedules(uuid);

-- Un aviso un día antes y otro 30 minutos antes de la fecha anunciada: al administrador, todo lo que falta;
-- a la secretaría, solo los horarios
create or replace function public.summer_warn_missing_schedules()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v public.academic_periods; v_soon boolean; v_all text; v_schedules text; v_when text; n int := 0;
begin
  if public.maintenance_on() then return 0; end if;
  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active and state::text = 'confirmacion_final'
       and confirmation_closes_at > now()
       and ((confirmation_closes_at <= now() + interval '1 day' and schedule_warned_for is distinct from confirmation_closes_at)
         or (confirmation_closes_at <= now() + interval '30 minutes' and schedule_warned_soon_for is distinct from confirmation_closes_at))
     for update skip locked
  loop
    v_soon := v.confirmation_closes_at <= now() + interval '30 minutes';
    select string_agg(format('%s: falta %s', course_name, needs), '. ' order by course_name),
           string_agg(course_name, ', ' order by course_name) filter (where needs_schedule)
      into v_all, v_schedules from public.summer_closing_gaps(v.id);
    continue when v_all is null;

    v_when := case when v_soon then 'hoy ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'HH24:MI')
                   else to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') end;
    perform public.notify(array(select id from public.profiles where role = 'admin' and is_active), 'propuesta',
      'Todavía no puedes cerrar el sondeo 2 (anunciado: ' || v_when || ')',
      v_all || '. Resuélvelo o descarta el curso.', '/admin/periodos');
    if v_schedules is not null then
      perform public.notify(public.secretary_ids(), 'propuesta', 'Faltan horarios para cerrar el sondeo 2 (anunciado: ' || v_when || ')',
        v_schedules || '. Compártelos cuanto antes: sin ellos, el sondeo 2 no puede cerrar.', '/secretaria/horarios');
    end if;
    -- Con el aviso de 30 minutos ya no hace falta el de un día antes
    update public.academic_periods
       set schedule_warned_for = confirmation_closes_at,
           schedule_warned_soon_for = case when v_soon then confirmation_closes_at else schedule_warned_soon_for end
     where id = v.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Cambio de etapa y mantenimiento ----------
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('set_period_state',
     $a$  -- Con la fecha ya vencida se cerraría otra vez al minuto
  if v.type = 'verano' and prev is distinct from p_state::text
     and ((p_state::text = 'sondeo_abierto' and v.survey_closes_at <= now())
       or (p_state::text = 'confirmacion_final' and v.confirmation_closes_at <= now())) then
    raise exception 'La fecha de cierre de ese sondeo ya pasó. Cámbiala o bórrala antes de abrirlo.';
  end if;
$a$,
     $b$  -- El sondeo 2 puede empezar sin docente, horario ni precio, pero no cerrar: nadie debe quedar inscrito a ciegas
  if v.type = 'verano' and ((prev = 'confirmacion_final' and p_state::text in ('sondeo_2_cerrado', 'cursos_confirmados'))
                         or (prev = 'sondeo_2_cerrado' and p_state::text = 'cursos_confirmados')) then
    select string_agg(format('%s: falta %s', course_name, needs), '. ' order by course_name) into missing
      from public.summer_closing_gaps(p_period_id);
    if missing is not null then
      raise exception 'Todavía no se puede cerrar el sondeo 2. %', missing;
    end if;
  end if;

  -- El plazo para cambiar empieza al cerrar el sondeo 2: uno anterior ya no vale
  if v.type = 'verano' and p_state::text = 'confirmacion_final' and v.change_closes_at is not null then
    update public.academic_periods set change_closes_at = null where id = p_period_id;
  end if;
$b$),
    ('set_period_state',
     $a$    -- El sondeo 2 puede empezar sin horarios, pero no terminar: nadie debe quedar inscrito a ciegas
    select string_agg(distinct format('%s (%s)', public.pretty_course_name(c.name),
                             coalesce(s.teacher_name, pr.full_name, 'sin docente')), ', ')
      into missing
    from public.sections s
    join public.courses c on c.id = s.course_id
    join public.summer_course_settings scs
      on scs.period_id = s.period_id and scs.course_id = s.course_id and scs.status = 'confirmado'
    left join public.summer_demand_counts d on d.period_id = s.period_id and d.course_id = s.course_id
    left join public.profiles pr on pr.id = s.teacher_id
    where s.period_id = p_period_id and s.is_open
      and coalesce(d.interested, 0) >= case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, v.default_min_interested) end
      and public.summer_section_status(s.id) <> 'publicado';
    if missing is not null then
      raise exception 'Falta que la secretaría comparta el horario de: %', missing;
    end if;

$a$, ''),
    ('set_period_state', $a$Antes pon la fecha del «Plazo para cambiar de curso», para que$a$,
                         $b$Elige cuánto dura el «Plazo para cambiar de curso», para que$b$),
    -- La fecha anunciada pudo pasar: no se vuelve a anunciar
    ('set_period_state', $a$coalesce(' Cierra el ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')$a$,
                         $b$case when v.confirmation_closes_at > now() then ' Cierra el ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') else '' end$b$),
    ('set_period_state', $a$coalesce(' Cierra el ' || to_char(v.survey_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')$a$,
                         $b$case when v.survey_closes_at > now() then ' Cierra el ' || to_char(v.survey_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') else '' end$b$),
    -- Una fecha anunciada que pasa durante la pausa no cierra nada: no hace falta otra para reanudar
    ('maintenance_overdue', $a$                   when 'sondeo_abierto'     then ap.survey_closes_at
                   when 'confirmacion_final' then ap.confirmation_closes_at
$a$, ''),
    ('end_maintenance', $a$       set survey_closes_at       = case when o.state = 'sondeo_abierto'     then p_closes_at else survey_closes_at end,
           confirmation_closes_at = case when o.state = 'confirmacion_final' then p_closes_at else confirmation_closes_at end,
           payment_closes_at      =$a$, $b$       set payment_closes_at      =$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;

-- ---------- Cerrar el sondeo 2 y empezar el plazo ----------
-- Si algún curso elegido no se abre y otro sí, el plazo empieza ahora y dura p_minutes. Si no, el sondeo 2
-- solo cierra. También sirve con el sondeo 2 ya cerrado. Devuelve hasta cuándo se puede cambiar, o nulo.
create function public.close_summer_round2(p_period_id uuid, p_minutes integer default null)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare v_state text; v_until timestamptz;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  select state::text into v_state from public.academic_periods
   where id = p_period_id and type = 'verano' and state::text in ('confirmacion_final', 'sondeo_2_cerrado') for update;
  if not found then raise exception 'El sondeo 2 no está abierto'; end if;

  if p_minutes is not null
     and exists (select 1 from public.summer_final_preview(p_period_id) where outcome = 'no_se_abre' and interested > 0)
     and exists (select 1 from public.summer_final_preview(p_period_id) where outcome <> 'no_se_abre') then
    if p_minutes not between 5 and 43200 then
      raise exception 'El plazo para cambiar de curso dura entre 5 minutos y 30 días';
    end if;
    -- Al minuto siguiente: los alumnos ven la hora sin segundos
    v_until := date_trunc('minute', now() + make_interval(mins => p_minutes) + interval '59 seconds');
    update public.academic_periods set change_closes_at = v_until where id = p_period_id;
    perform public.set_period_state(p_period_id, 'cursos_confirmados');
  elsif v_state = 'confirmacion_final' then
    perform public.set_period_state(p_period_id, 'sondeo_2_cerrado');
  else
    raise exception 'Ningún alumno necesita el plazo para cambiar de curso';
  end if;
  return v_until;
end $$;
revoke execute on function public.close_summer_round2(uuid, integer) from public, anon;
grant execute on function public.close_summer_round2(uuid, integer) to authenticated;
