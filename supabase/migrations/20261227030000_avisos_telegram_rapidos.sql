-- SICHA · Avisos de Telegram más rápidos (Helfer, 26 dic): los cambios de etapa salen a los 30 segundos
-- (antes 2 minutos) y los cursos abiertos a los 3 minutos (antes 5). El cambio de fecha sigue en 2 minutos.
-- El minutero pasa de correr cada minuto a cada 10 segundos; si no, los 30 segundos llegarían a minuto y medio.
alter table public.telegram_config add column ultima_llamada timestamptz;

create or replace function public.telegram_periodo_cambio()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_antes timestamptz;
  v_ahora timestamptz;
  v_etapa boolean;
begin
  if new.type <> 'verano' or not new.is_active then return null; end if;

  v_etapa := new.state is distinct from old.state
    and (new.state::text in ('sondeo_abierto', 'confirmacion_final', 'cursos_confirmados', 'horario_publicado')
      -- Los cierres, solo al avanzar: al volver atrás no se cerró nada
      or (new.state::text = 'cursos_en_evaluacion' and old.state::text = 'sondeo_abierto')
      or (new.state::text = 'sondeo_2_cerrado' and old.state::text = 'confirmacion_final'));
  if v_etapa then
    -- El aviso de etapa ya dice la fecha; el de la decisión final, además, los cursos
    update public.telegram_avisos set estado = 'omitido'
     where period_id = new.id and estado = 'pendiente'
       and (tipo = 'fecha' or (tipo = 'cursos' and new.state::text in ('cursos_confirmados', 'horario_publicado')));
    perform public.telegram_anotar(new.id, 'etapa', interval '30 seconds');
    return null;
  end if;

  -- La fecha límite que le toca a la etapa actual
  v_antes := case when new.state::text in ('configuracion', 'sondeo_abierto') then old.survey_closes_at
                  when new.state::text in ('cursos_en_evaluacion', 'confirmacion_final') then old.confirmation_closes_at
                  when new.state::text = 'cursos_confirmados' then old.change_closes_at end;
  v_ahora := case when new.state::text in ('configuracion', 'sondeo_abierto') then new.survey_closes_at
                  when new.state::text in ('cursos_en_evaluacion', 'confirmacion_final') then new.confirmation_closes_at
                  when new.state::text = 'cursos_confirmados' then new.change_closes_at end;
  if v_ahora > now()
     and (v_ahora is distinct from v_antes or not old.is_active)
     and not exists (select 1 from public.telegram_avisos
                      where period_id = new.id and tipo = 'etapa' and estado = 'pendiente') then
    perform public.telegram_anotar(new.id, 'fecha', interval '2 minutes');
  end if;
  return null;
end $$;

create or replace function public.telegram_curso_abierto()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status::text <> 'confirmado' then return null; end if;
  if tg_op = 'UPDATE' and old.status::text = 'confirmado' then return null; end if;
  if exists (select 1 from public.academic_periods
              where id = new.period_id and type = 'verano' and is_active) then
    -- 3 minutos desde el último curso: si se abren varios seguidos, sale un solo mensaje
    perform public.telegram_anotar(new.period_id, 'cursos', interval '3 minutes', array[new.course_id]);
  end if;
  return null;
end $$;

create or replace function public.telegram_minutero()
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  c          public.telegram_config;
  v_enviando boolean;
begin
  select * into c from public.telegram_config;

  update public.telegram_avisos a set estado = 'enviado'
   where a.estado = 'enviando'
     and not exists (select 1 from public.telegram_entregas e
                      where e.aviso_id = a.id and e.estado in ('pendiente', 'tomada'));

  if c.modo = 'apagado' then
    update public.telegram_avisos set estado = 'omitido' where estado = 'pendiente';
    return;
  end if;
  -- Si algo falló durante horas, un aviso viejo ya no sirve
  update public.telegram_avisos set estado = 'omitido'
   where estado = 'pendiente' and enviar_desde < now() - interval '6 hours';

  -- Falta un día para el cierre. No hace falta si se avisó de esa fecha hace poco.
  insert into public.telegram_avisos (period_id, tipo, limite, enviar_desde)
  select p.id, 'recordatorio', p.limite, now()
    from (select id, case state::text when 'sondeo_abierto' then survey_closes_at
                                      when 'confirmacion_final' then confirmation_closes_at end as limite
            from public.academic_periods where type = 'verano' and is_active) p
   where p.limite > now() + interval '1 hour' and p.limite <= now() + interval '24 hours'
     and not exists (select 1 from public.telegram_avisos a
                      where a.period_id = p.id and a.tipo in ('etapa', 'fecha') and a.estado <> 'omitido'
                        and a.created_at > now() - interval '12 hours')
  on conflict do nothing;

  -- Solo se llama a la función si hay algo por enviar y no hay otro envío en marcha (cada uno dura
  -- hasta 50 segundos): dos a la vez pasarían el límite de Telegram. pg_net no existe fuera de Supabase.
  v_enviando := exists (select 1 from public.telegram_entregas where estado in ('pendiente', 'tomada'));
  if v_enviando and c.ultima_llamada > now() - interval '55 seconds' then return; end if;
  if v_enviando or exists (select 1 from public.telegram_avisos where estado = 'pendiente' and enviar_desde <= now()) then
    update public.telegram_config set ultima_llamada = now();
    if to_regnamespace('net') is not null then
      execute 'select net.http_post(url := $1, headers := $2, body := $3)'
        using c.url, jsonb_build_object('Content-Type', 'application/json', 'x-sicha-token', c.token), '{}'::jsonb;
    end if;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    perform cron.schedule('avisos-telegram', '10 seconds', 'select public.telegram_minutero()');
  end if;
end $$;
