-- SICHA · Avisos automáticos por Telegram (Helfer, 26 dic)
-- Quien usa @SichaNegritaBot recibe un mensaje cuando el verano activo cambia:
--   etapa         se abre el sondeo 1 o el 2, sale la decisión final o el horario guía
--   fecha         se fija o cambia la fecha límite de la etapa actual
--   cursos        se abren cursos (se juntan los que se abren seguidos)
--   recordatorio  falta un día para que cierre un sondeo
-- Los triggers solo anotan qué pasó. El texto se arma al enviar, con los datos de ese momento:
-- si el admin corrige algo en los minutos de espera, sale lo corregido (o no sale nada).
-- Un minutero llama a la función telegram-negrita, que es la que tiene el token del bot.

-- ---------- Tablas (solo las usa la función del bot; la web no las ve) ----------
create table public.telegram_config (
  id            boolean primary key default true check (id),
  -- apagado: no se anota nada · prueba: solo a los chats de prueba · todos: a todos los suscritos
  modo          text not null default 'prueba' check (modo in ('apagado', 'prueba', 'todos')),
  url           text not null default 'https://shutwpgjgbbdihxzydpl.supabase.co/functions/v1/telegram-negrita',
  token         text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  codigo_prueba text not null default replace(gen_random_uuid()::text, '-', '')
);
insert into public.telegram_config default values;

-- Solo el número de chat: ni nombre, ni usuario, ni qué alumno es
create table public.telegram_suscriptores (
  chat_id    bigint primary key,
  activo     boolean not null default true,   -- false: escribió /silenciar
  bloqueado  boolean not null default false,  -- Telegram dijo que bloqueó al bot
  es_prueba  boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.telegram_avisos (
  id           bigint generated always as identity primary key,
  period_id    uuid not null references public.academic_periods (id) on delete cascade,
  tipo         text not null check (tipo in ('etapa', 'fecha', 'cursos', 'recordatorio')),
  curso_ids    uuid[] not null default '{}',
  limite       timestamptz,                   -- recordatorio: el cierre que recuerda
  estado       text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'omitido')),
  enviar_desde timestamptz not null,
  texto        text,
  created_at   timestamptz not null default now()
);
create unique index telegram_avisos_un_pendiente on public.telegram_avisos (period_id, tipo) where estado = 'pendiente';
create unique index telegram_avisos_un_recordatorio on public.telegram_avisos (period_id, limite) where tipo = 'recordatorio';

create table public.telegram_entregas (
  aviso_id  bigint not null references public.telegram_avisos (id) on delete cascade,
  chat_id   bigint not null references public.telegram_suscriptores (chat_id) on delete cascade,
  estado    text not null default 'pendiente' check (estado in ('pendiente', 'tomada', 'enviado', 'fallido')),
  intentos  smallint not null default 0,
  tomada_at timestamptz,
  primary key (aviso_id, chat_id)
);
create index telegram_entregas_por_enviar on public.telegram_entregas (aviso_id) where estado in ('pendiente', 'tomada');
create index telegram_entregas_chat on public.telegram_entregas (chat_id);

alter table public.telegram_config       enable row level security;
alter table public.telegram_suscriptores enable row level security;
alter table public.telegram_avisos       enable row level security;
alter table public.telegram_entregas     enable row level security;
revoke all on public.telegram_config, public.telegram_suscriptores, public.telegram_avisos, public.telegram_entregas
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.telegram_config, public.telegram_suscriptores, public.telegram_avisos, public.telegram_entregas to service_role;

-- ---------- Anotar qué pasó ----------
create function public.telegram_anotar(p_period_id uuid, p_tipo text, p_espera interval, p_cursos uuid[] default '{}')
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select modo from public.telegram_config) is not distinct from 'apagado' then return; end if;
  insert into public.telegram_avisos (period_id, tipo, curso_ids, enviar_desde)
  values (p_period_id, p_tipo, p_cursos, now() + p_espera)
  on conflict (period_id, tipo) where estado = 'pendiente' do update
    set enviar_desde = excluded.enviar_desde,
        curso_ids = array(select distinct unnest(public.telegram_avisos.curso_ids || excluded.curso_ids));
end $$;

create function public.telegram_periodo_cambio()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_antes timestamptz;
  v_ahora timestamptz;
  v_etapa boolean;
begin
  if new.type <> 'verano' or not new.is_active then return null; end if;

  v_etapa := new.state is distinct from old.state
    and new.state::text in ('sondeo_abierto', 'confirmacion_final', 'cursos_confirmados', 'horario_publicado');
  if v_etapa then
    -- El aviso de etapa ya dice la fecha; el de la decisión final, además, los cursos
    update public.telegram_avisos set estado = 'omitido'
     where period_id = new.id and estado = 'pendiente'
       and (tipo = 'fecha' or (tipo = 'cursos' and new.state::text in ('cursos_confirmados', 'horario_publicado')));
    perform public.telegram_anotar(new.id, 'etapa', interval '2 minutes');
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
create trigger academic_periods_telegram after update on public.academic_periods
  for each row execute function public.telegram_periodo_cambio();

create function public.telegram_curso_abierto()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status::text <> 'confirmado' then return null; end if;
  if tg_op = 'UPDATE' and old.status::text = 'confirmado' then return null; end if;
  if exists (select 1 from public.academic_periods
              where id = new.period_id and type = 'verano' and is_active) then
    -- 5 minutos desde el último curso: si se abren varios seguidos, sale un solo mensaje
    perform public.telegram_anotar(new.period_id, 'cursos', interval '5 minutes', array[new.course_id]);
  end if;
  return null;
end $$;
create trigger summer_course_settings_telegram after insert or update on public.summer_course_settings
  for each row execute function public.telegram_curso_abierto();

-- ---------- Lo que llama la función del bot ----------
-- Quien le escribe al bot queda suscrito. Con el código, el chat pasa a ser de prueba.
create function public.telegram_registrar(p_chat_id bigint, p_codigo text default null)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare v_prueba boolean := coalesce(p_codigo = (select codigo_prueba from public.telegram_config), false);
begin
  insert into public.telegram_suscriptores as s (chat_id, es_prueba) values (p_chat_id, v_prueba)
  on conflict (chat_id) do update
    set bloqueado = false, es_prueba = s.es_prueba or v_prueba, activo = s.activo or v_prueba
    where s.bloqueado or v_prueba;
  return v_prueba;
end $$;

-- Reparte un aviso ya escrito. p_desde evita perder un curso que se sumó mientras se escribía.
create function public.telegram_repartir(p_aviso_id bigint, p_desde timestamptz, p_texto text)
returns int language plpgsql security invoker set search_path = ''
as $$
declare n int;
begin
  update public.telegram_avisos set estado = 'enviando', texto = p_texto
   where id = p_aviso_id and estado = 'pendiente' and enviar_desde = p_desde;
  if not found then return 0; end if;
  insert into public.telegram_entregas (aviso_id, chat_id)
  select p_aviso_id, s.chat_id
    from public.telegram_suscriptores s, public.telegram_config c
   where s.activo and not s.bloqueado and (c.modo = 'todos' or (c.modo = 'prueba' and s.es_prueba));
  get diagnostics n = row_count;
  if n = 0 then update public.telegram_avisos set estado = 'omitido' where id = p_aviso_id; end if;
  return n;
end $$;

create function public.telegram_tomar_entregas(p_max int)
returns table (aviso_id bigint, chat_id bigint, texto text) language sql security invoker set search_path = ''
as $$
  with t as (
    select e.aviso_id, e.chat_id from public.telegram_entregas e
     where e.estado = 'pendiente' or (e.estado = 'tomada' and e.tomada_at < now() - interval '5 minutes')
     order by e.aviso_id, e.chat_id limit p_max for update skip locked
  )
  update public.telegram_entregas e
     set estado = 'tomada', tomada_at = now(), intentos = e.intentos + 1
    from t, public.telegram_avisos a
   where e.aviso_id = t.aviso_id and e.chat_id = t.chat_id and a.id = e.aviso_id
  returning e.aviso_id, e.chat_id, a.texto
$$;

-- p_resultado: ok · bloqueado (ya no se le escribe) · espera (Telegram pidió ir más lento) · error (3 intentos)
create function public.telegram_marcar(p_aviso_id bigint, p_chat_id bigint, p_resultado text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  update public.telegram_entregas
     set estado = case when p_resultado = 'ok' then 'enviado'
                       when p_resultado = 'bloqueado' or (p_resultado = 'error' and intentos >= 3) then 'fallido'
                       else 'pendiente' end
   where aviso_id = p_aviso_id and chat_id = p_chat_id;
  if p_resultado = 'bloqueado' then
    update public.telegram_suscriptores set bloqueado = true where chat_id = p_chat_id;
  end if;
end $$;

-- ---------- Minutero ----------
create function public.telegram_minutero()
returns void language plpgsql security invoker set search_path = ''
as $$
declare c public.telegram_config;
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

  -- Solo se llama a la función si hay algo por enviar. pg_net no existe fuera de Supabase.
  if exists (select 1 from public.telegram_avisos where estado = 'pendiente' and enviar_desde <= now())
     or exists (select 1 from public.telegram_entregas where estado in ('pendiente', 'tomada')) then
    if to_regnamespace('net') is not null then
      execute 'select net.http_post(url := $1, headers := $2, body := $3)'
        using c.url, jsonb_build_object('Content-Type', 'application/json', 'x-sicha-token', c.token), '{}'::jsonb;
    end if;
  end if;
end $$;

revoke all on function
  public.telegram_anotar(uuid, text, interval, uuid[]), public.telegram_periodo_cambio(), public.telegram_curso_abierto(),
  public.telegram_registrar(bigint, text), public.telegram_repartir(bigint, timestamptz, text),
  public.telegram_tomar_entregas(int), public.telegram_marcar(bigint, bigint, text), public.telegram_minutero()
  from public, anon, authenticated;
grant execute on function
  public.telegram_registrar(bigint, text), public.telegram_repartir(bigint, timestamptz, text),
  public.telegram_tomar_entregas(int), public.telegram_marcar(bigint, bigint, text)
  to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    perform cron.schedule('avisos-telegram', '* * * * *', 'select public.telegram_minutero()');
  end if;
end $$;
