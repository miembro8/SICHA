-- Los sondeos 1 y 2 cierran solos en su fecha, si la tienen, o antes con el botón (Helfer, 31 dic).
-- El sondeo 2 no cierra si a un curso que se abre le falta docente, horario o precio: sigue abierto hasta que el
-- administrador ponga otra fecha o lo cierre. El plazo para cambiar de curso empieza al cerrar y dura change_minutes.

alter table public.academic_periods
  add column change_minutes integer not null default 720 check (change_minutes between 5 and 43200),
  add column round2_missed_at timestamptz;
comment on column public.academic_periods.change_minutes is 'Verano: cuánto dura el plazo para cambiar de curso, desde que cierra el sondeo 2';
comment on column public.academic_periods.round2_missed_at is 'Fecha del sondeo 2 que pasó sin cerrarlo porque faltaba docente, horario o precio';
comment on column public.academic_periods.survey_closes_at is 'Verano: cuándo cierra solo el sondeo 1. Sin fecha, lo cierra el administrador';
comment on column public.academic_periods.confirmation_closes_at is 'Verano: cuándo cierra solo el sondeo 2. Sin fecha, lo cierra el administrador';

-- ---------- Una fecha pasada cerraría la etapa al minuto, y no se deshace ----------
create function public.summer_past_date_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'Esa fecha ya pasó. Elige una futura.';
end $$;
create trigger academic_periods_past_date_guard
  before update of survey_closes_at, confirmation_closes_at, payment_closes_at on public.academic_periods
  for each row when (new.type = 'verano' and (
       (new.survey_closes_at is distinct from old.survey_closes_at and new.survey_closes_at <= now())
    or (new.confirmation_closes_at is distinct from old.confirmation_closes_at and new.confirmation_closes_at <= now())
    or (new.payment_closes_at is distinct from old.payment_closes_at and new.payment_closes_at <= now())))
  execute function public.summer_past_date_guard();

-- ---------- Lo que hace el administrador, también sin sesión para el cierre por fecha ----------
alter function public.set_period_state(uuid, public.period_state, text) rename to set_period_state_internal;
alter function public.summer_final_preview(uuid) rename to summer_final_preview_internal;
revoke execute on function public.set_period_state_internal(uuid, public.period_state, text), public.summer_final_preview_internal(uuid)
  from public, anon, authenticated;

do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('set_period_state_internal', $a$  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
$a$, ''),
    ('set_period_state_internal', $a$  prev := v.state::text;
$a$, $b$  prev := v.state::text;

  -- Con la fecha ya vencida se cerraría al minuto
  if v.type = 'verano' and prev is distinct from p_state::text
     and ((p_state::text = 'sondeo_abierto' and v.survey_closes_at <= now())
       or (p_state::text = 'confirmacion_final' and v.confirmation_closes_at <= now())) then
    raise exception 'La fecha de cierre de ese sondeo ya pasó. Cámbiala o bórrala antes de abrirlo.';
  end if;
$b$),
    ('summer_final_preview_internal', ' and public.is_admin()', ''),
    -- Si la fecha pasó durante la pausa, hace falta otra para reanudar; la del sondeo 2 que ya se dejó pasar, no
    ('maintenance_overdue', $a$                   when 'confirmacion_pago'  then$a$,
     $b$                   when 'sondeo_abierto'     then ap.survey_closes_at
                   when 'confirmacion_final' then case when ap.round2_missed_at is distinct from ap.confirmation_closes_at then ap.confirmation_closes_at end
                   when 'confirmacion_pago'  then$b$),
    ('end_maintenance', $a$       set payment_closes_at      =$a$,
     $b$       set survey_closes_at       = case when o.state = 'sondeo_abierto'     then p_closes_at else survey_closes_at end,
           confirmation_closes_at = case when o.state = 'confirmacion_final' then p_closes_at else confirmation_closes_at end,
           payment_closes_at      =$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;

create function public.set_period_state(p_period_id uuid, p_state public.period_state, p_comment text default null)
returns public.academic_periods language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  return public.set_period_state_internal(p_period_id, p_state, p_comment);
end $$;

create function public.summer_final_preview(p_period_id uuid)
returns table (course_id uuid, course_name text, teachers text, interested integer, min_interested integer,
               outcome text, reason text, has_letter boolean, needs text)
language sql stable security definer set search_path = ''
as $$ select * from public.summer_final_preview_internal(p_period_id) where public.is_admin() $$;

revoke execute on function public.set_period_state(uuid, public.period_state, text), public.summer_final_preview(uuid) from public, anon;
grant execute on function public.set_period_state(uuid, public.period_state, text), public.summer_final_preview(uuid) to authenticated;

-- ---------- Cerrar el sondeo 2 y empezar el plazo ----------
-- Cursos elegidos que no se abren, si otro sí se abre: sus alumnos necesitan el plazo. Nulo si no hace falta
create function public.summer_change_courses(p_period_id uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case when bool_or(outcome <> 'no_se_abre')
              then string_agg(course_name, ', ' order by course_name) filter (where outcome = 'no_se_abre' and interested > 0) end
    from public.summer_final_preview_internal(p_period_id)
$$;

create function public.summer_duration_text(p_minutes integer)
returns text language sql immutable set search_path = ''
as $$
  select case when p_minutes = 60 then '1 hora' when p_minutes % 60 = 0 then p_minutes / 60 || ' horas' else p_minutes || ' minutos' end
$$;

-- Devuelve hasta cuándo se puede cambiar, o nulo si no hizo falta el plazo
create function public.close_summer_round2_internal(p_period_id uuid, p_minutes integer)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare v public.academic_periods; v_minutes int; v_until timestamptz;
begin
  select * into v from public.academic_periods
   where id = p_period_id and type = 'verano' and state::text in ('confirmacion_final', 'sondeo_2_cerrado') for update;
  if not found then raise exception 'El sondeo 2 no está abierto'; end if;

  if public.summer_change_courses(p_period_id) is not null then
    v_minutes := coalesce(p_minutes, v.change_minutes);
    if v_minutes not between 5 and 43200 then
      raise exception 'El plazo para cambiar de curso dura entre 5 minutos y 30 días';
    end if;
    -- Al minuto siguiente: los alumnos ven la hora sin segundos
    v_until := date_trunc('minute', now() + make_interval(mins => v_minutes) + interval '59 seconds');
    update public.academic_periods set change_closes_at = v_until where id = p_period_id;
    perform public.set_period_state_internal(p_period_id, 'cursos_confirmados');
  elsif v.state::text = 'confirmacion_final' then
    perform public.set_period_state_internal(p_period_id, 'sondeo_2_cerrado');
  else
    raise exception 'Ningún alumno necesita el plazo para cambiar de curso';
  end if;
  return v_until;
end $$;

create or replace function public.close_summer_round2(p_period_id uuid, p_minutes integer default null)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  return public.close_summer_round2_internal(p_period_id, p_minutes);
end $$;

-- ---------- Cierre por fecha ----------
create function public.close_due_surveys()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v public.academic_periods; v_admins uuid[]; v_all text; v_schedules text; v_until timestamptz; n int := 0;
begin
  if public.maintenance_on() then return 0; end if;       -- con SICHA en pausa los alumnos no pueden responder
  v_admins := array(select id from public.profiles where role = 'admin' and is_active);
  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active
       and ((state::text = 'sondeo_abierto' and survey_closes_at <= now())
         or (state::text = 'confirmacion_final' and confirmation_closes_at <= now() and round2_missed_at is distinct from confirmation_closes_at))
     for update skip locked
  loop
    if v.state::text = 'sondeo_abierto' then
      perform public.set_period_state_internal(v.id, 'cursos_en_evaluacion');
      perform public.notify(v_admins, 'sondeo', 'El sondeo 1 cerró en su fecha',
        'Mira qué pidieron los alumnos y abre los cursos.', '/admin/verano');
      n := n + 1;
      continue;
    end if;

    select string_agg(format('%s: falta %s', course_name, needs), '. ' order by course_name),
           string_agg(course_name, ', ' order by course_name) filter (where needs_schedule)
      into v_all, v_schedules from public.summer_closing_gaps(v.id);
    if v_all is not null then
      update public.academic_periods set round2_missed_at = confirmation_closes_at where id = v.id;
      perform public.notify(v_admins, 'propuesta', 'El sondeo 2 no se cerró: falta información',
        v_all || '. Sigue abierto: pon una nueva fecha, o ciérralo tú cuando esté completo.', '/admin/periodos');
      if v_schedules is not null then
        perform public.notify(public.secretary_ids(), 'propuesta', 'El sondeo 2 no se cerró: faltan horarios',
          v_schedules || '. Compártelos cuanto antes.', '/secretaria/horarios');
      end if;
      continue;
    end if;

    v_until := public.close_summer_round2_internal(v.id, null);
    perform public.notify(v_admins, 'sondeo', 'El sondeo 2 cerró en su fecha',
      case when v_until is null then 'No hace falta el plazo para cambiar de curso. Revisa el resultado y sigue con el próximo paso.'
           else 'Empezó el plazo para cambiar de curso: termina el ' || to_char(v_until at time zone 'America/Lima', 'DD/MM HH24:MI') || '.' end,
      '/admin/periodos');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Avisos antes del cierre ----------
-- Un día antes, si falta algo. 30 minutos antes, siempre: lo que falta y qué plazo empezaría.
-- A la secretaría, solo los horarios
create or replace function public.summer_warn_missing_schedules()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v public.academic_periods; v_soon boolean; v_all text; v_schedules text; v_when text; v_change text; n int := 0;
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
    continue when v_all is null and not v_soon;

    v_when := to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI');
    v_change := public.summer_change_courses(v.id);
    perform public.notify(array(select id from public.profiles where role = 'admin' and is_active), 'propuesta',
      'El sondeo 2 cierra el ' || v_when || case when v_all is not null then ' y falta información' else '' end,
      concat_ws(' ',
        v_all || '. Si llega la hora y sigue faltando, no se cerrará. Si crees que esta fecha queda corta, puedes modificarla.',
        case when v_soon and v_change is not null then
               format('No se abrirían: %s. Sus alumnos tendrían %s para cambiar, hasta el %s. Todavía puedes cambiar esa duración.', v_change,
                 public.summer_duration_text(v.change_minutes),
                 to_char((v.confirmation_closes_at + make_interval(mins => v.change_minutes)) at time zone 'America/Lima', 'DD/MM HH24:MI'))
             when v_soon and v_all is null then 'Con los votos de ahora no haría falta el plazo para cambiar de curso.' end),
      '/admin/periodos');
    if v_schedules is not null then
      perform public.notify(public.secretary_ids(), 'propuesta', 'Faltan horarios: el sondeo 2 cierra el ' || v_when,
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

revoke execute on function public.summer_change_courses(uuid), public.summer_duration_text(integer),
  public.close_summer_round2_internal(uuid, integer), public.close_due_surveys() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('cerrar-sondeos', '* * * * *', 'select public.close_due_surveys()');
    perform cron.schedule('avisar-horarios-faltantes', '* * * * *', 'select public.summer_warn_missing_schedules()');
  end if;
end $$;
