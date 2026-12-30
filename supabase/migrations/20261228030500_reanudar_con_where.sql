-- SICHA · «Reanudar» fallaba desde la web: «UPDATE requires a WHERE clause» (27 dic)
-- La API de Supabase carga safeupdate, que rechaza todo UPDATE o DELETE sin WHERE, también dentro de funciones.
-- Único cambio frente a 20261227090000_mantenimiento: «where is_on» al apagar el mantenimiento.
create or replace function public.end_maintenance(p_send_notices boolean, p_closes_at timestamptz default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare o record;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador puede reanudar SICHA'; end if;
  perform 1 from public.maintenance where is_on for update;
  if not found then raise exception 'SICHA ya está abierta'; end if;

  select * into o from public.maintenance_overdue() limit 1;
  if o.period_id is not null and (p_closes_at is null or p_closes_at <= now()) then
    raise exception 'Una fecha de cierre venció durante el mantenimiento. Elige una nueva, que sea futura.';
  end if;

  update public.maintenance set is_on = false, message = null, started_at = null where is_on;

  update public.telegram_avisos
     set estado       = case when coalesce(p_send_notices, false) then 'pendiente' else 'omitido' end,
         enviar_desde = now() + interval '10 seconds'
   where estado = 'pendiente' and enviar_desde = public.maintenance_hold_date();

  -- Fijar la fecha nueva la avisa por Telegram, como siempre
  if o.period_id is not null then
    update public.academic_periods
       set survey_closes_at       = case when o.state = 'sondeo_abierto'     then p_closes_at else survey_closes_at end,
           confirmation_closes_at = case when o.state = 'confirmacion_final' then p_closes_at else confirmation_closes_at end,
           payment_closes_at      = case when o.state = 'confirmacion_pago'  then p_closes_at else payment_closes_at end,
           change_closes_at       = case when o.state = 'cursos_confirmados' then p_closes_at else change_closes_at end
     where id = o.period_id;
  end if;

  -- Si el aviso de inicio todavía no salió, no hace falta ninguno de los dos
  update public.telegram_avisos set estado = 'omitido' where estado = 'pendiente' and tipo = 'mantenimiento_inicio';
  if not found then
    insert into public.telegram_avisos (tipo, enviar_desde)
    select 'mantenimiento_fin', now() from public.telegram_config where modo <> 'apagado';
  end if;
end $$;
