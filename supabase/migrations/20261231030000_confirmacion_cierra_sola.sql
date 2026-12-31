-- La etapa «confirmar o descartar» se cierra sola en su fecha: sale quien no respondió y se cierran los cursos bajo su
-- mínimo que no tienen carta. El administrador ya no la cierra. El plazo para cambiar de curso, una vez vencido, no se reabre.

alter function public.close_summer_decisions(uuid) rename to close_summer_decisions_internal;
create or replace function public.close_summer_decisions_internal(p_period_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  per     public.academic_periods;
  v_out   uuid[];
  v_left  int;
begin
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_decisions_closed_at is not null then
    raise exception 'Las decisiones de los alumnos no están abiertas';
  end if;

  with fuera as (
    update public.summer_selections se set withdrawn_at = now(), payment_withdrawn_at = now()
      from public.summer_surveys sv, public.summer_course_settings scs
     where sv.id = se.survey_id and sv.period_id = p_period_id and se.withdrawn_at is null and sv.payment_decided_at is null
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado' and scs.letter_at is null
    returning sv.student_id)
  select array_agg(distinct student_id) into v_out from fuera;

  -- La fecha del formulario se pone aparte, antes de abrirlo
  update public.academic_periods set payment_decisions_closed_at = now(), payment_closes_at = null where id = p_period_id;
  perform public.summer_close_below_min(p_period_id);
  perform public.notify(v_out, 'sondeo', per.name || ': saliste de la lista',
    'No confirmaste ni descartaste a tiempo, así que ya no cuentas en ese curso.', '/verano');

  select count(distinct sv.student_id) into v_left
    from public.summer_surveys sv
    join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
    join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
   where sv.period_id = p_period_id;
  perform public.notify(array(select id from public.profiles where role = 'admin' and is_active), 'sondeo',
    'Cerró el plazo para confirmar o descartar',
    case when v_left = 0 then 'Ningún curso llegó a su mínimo.'
         else format('%s. Dales acceso al formulario de Google y ábrelo.', case v_left when 1 then 'Sigue 1 alumno' else format('Siguen %s alumnos', v_left) end) end,
    '/admin/verano');
end $$;
revoke execute on function public.close_summer_decisions_internal(uuid) from public, anon, authenticated;

create function public.close_due_summer_decisions()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v uuid; n int := 0;
begin
  if public.maintenance_on() then return 0; end if;       -- con SICHA en pausa los alumnos no pueden responder
  for v in
    select id from public.academic_periods
     where type = 'verano' and is_active and state::text = 'confirmacion_pago'
       and payment_decisions_closed_at is null and payment_closes_at <= now()
     for update skip locked
  loop
    perform public.close_summer_decisions_internal(v);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.close_due_summer_decisions() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('cerrar-confirmacion', '* * * * *', 'select public.close_due_summer_decisions()');
  end if;
end $$;

create function public.summer_change_window_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'El plazo para cambiar de curso ya cerró y no se abre otra vez';
end $$;
create trigger academic_periods_change_window_guard before update of change_closes_at on public.academic_periods
  for each row when (old.type = 'verano' and old.state::text = 'cursos_confirmados' and new.state = old.state
    and old.change_closes_at <= now() and new.change_closes_at is distinct from old.change_closes_at)
  execute function public.summer_change_window_guard();
