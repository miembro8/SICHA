-- SICHA · Telegram conectado a cada alumno (Helfer, 31 dic)
--   · «Conectar mi Telegram» abre el bot con un código de un solo uso; al pulsar «Iniciar», el bot lo devuelve y queda conectado
--   · El administrador avisa a quienes no enviaron el formulario o deben corregirlo: campanita a todos, Telegram a los conectados
-- El envío usa la misma cola y el mismo minutero que los demás avisos.

create table public.telegram_vinculos (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  chat_id    bigint not null unique references public.telegram_suscriptores(chat_id) on delete cascade,
  linked_at  timestamptz not null default now()
);
create table public.telegram_codigos (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  codigo     text not null unique,
  vence_at   timestamptz not null
);
alter table public.telegram_vinculos enable row level security;
alter table public.telegram_codigos  enable row level security;
revoke all on public.telegram_vinculos, public.telegram_codigos from public, anon, authenticated;     -- solo por las funciones de abajo
grant select, insert, update, delete on public.telegram_vinculos, public.telegram_codigos to service_role;
create trigger a_maintenance_guard before insert or update or delete on public.telegram_vinculos
  for each statement execute function public.maintenance_guard();
create trigger a_maintenance_guard before insert or update or delete on public.telegram_codigos
  for each statement execute function public.maintenance_guard();

-- ---------- El alumno ----------
create function public.telegram_link_code()
returns text language plpgsql security definer set search_path = ''
as $$
declare v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_active) then raise exception 'Vuelve a entrar a SICHA'; end if;
  insert into public.telegram_codigos (student_id, codigo, vence_at) values (auth.uid(), v_code, now() + interval '15 minutes')
  on conflict (student_id) do update set codigo = excluded.codigo, vence_at = excluded.vence_at;
  return v_code;
end $$;

-- conectado · silenciado (escribió /silenciar) · bloqueado (bloqueó al bot) · no
create function public.my_telegram_status()
returns text language sql stable security definer set search_path = ''
as $$
  select coalesce((select case when s.bloqueado then 'bloqueado' when not s.activo then 'silenciado' else 'conectado' end
                     from public.telegram_vinculos v join public.telegram_suscriptores s using (chat_id)
                    where v.student_id = auth.uid()), 'no')
$$;

create function public.telegram_unlink()
returns void language sql security definer set search_path = ''
as $$ delete from public.telegram_vinculos where student_id = auth.uid() $$;

-- ---------- El bot ----------
-- Devuelve de quién es el código, o null si ya se usó o venció. Un chat es de un solo alumno: vale la última conexión
create function public.telegram_vincular(p_chat_id bigint, p_codigo text)
returns text language plpgsql security invoker set search_path = ''
as $$
declare v_student uuid;
begin
  delete from public.telegram_codigos where codigo = p_codigo and vence_at > now() returning student_id into v_student;
  if v_student is null then return null; end if;
  insert into public.telegram_suscriptores (chat_id) values (p_chat_id)
  on conflict (chat_id) do update set activo = true, bloqueado = false;
  delete from public.telegram_vinculos where chat_id = p_chat_id or student_id = v_student;
  insert into public.telegram_vinculos (student_id, chat_id) values (v_student, p_chat_id);
  return (select concat_ws(', código ', full_name, code) from public.profiles where id = v_student);
end $$;

-- ---------- El administrador ----------
alter table public.telegram_avisos drop constraint telegram_avisos_tipo_check;
alter table public.telegram_avisos add constraint telegram_avisos_tipo_check
  check (tipo in ('etapa', 'fecha', 'cursos', 'recordatorio', 'precio', 'docente', 'horario', 'precio_final',
                  'mantenimiento_inicio', 'mantenimiento_fin', 'formulario_falta', 'formulario_corregir'));

-- Quiénes recibirían un aviso por Telegram ahora
create function public.telegram_reachable()
returns table (student_id uuid, chat_id bigint) language sql stable security definer set search_path = ''
as $$
  select v.student_id, v.chat_id
    from public.telegram_vinculos v join public.telegram_suscriptores s using (chat_id), public.telegram_config c
   where s.activo and not s.bloqueado and (c.modo = 'todos' or (c.modo = 'prueba' and s.es_prueba))
$$;
create function public.telegram_reachable_students()
returns table (student_id uuid) language sql stable security definer set search_path = ''
as $$ select r.student_id from public.telegram_reachable() r where public.is_admin() $$;

-- p_kind: falta (no envió el formulario) | corregir. p_rows: [{student_id, detail}]; detail dice qué no coincide y solo sale en SICHA.
-- Devuelve a cuántos les llega también por Telegram
create function public.notify_summer_form(p_period_id uuid, p_kind text, p_rows jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare per public.academic_periods; r record; v_title text; v_body text; v_when text; v_open boolean; v_aviso bigint; n int;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  if p_kind is null or p_kind not in ('falta', 'corregir') then raise exception 'Aviso desconocido'; end if;
  select * into per from public.academic_periods where id = p_period_id;
  if per.type is distinct from 'verano' or per.payment_form_opened_at is null or per.payment_closed_at is not null then
    raise exception 'El formulario no está en revisión';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'No hay a quién avisar'; end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) x(student_id uuid)
             where not exists (select 1 from public.summer_surveys sv
                               join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
                               where sv.period_id = p_period_id and sv.student_id = x.student_id)) then
    raise exception 'La lista de alumnos cambió. Vuelve a cargar la página.';
  end if;

  v_open := per.payment_closes_at > now();
  v_when := to_char(per.payment_closes_at at time zone 'America/Lima', 'DD/MM, HH24:MI');
  if p_kind = 'falta' then
    v_title := 'Falta tu formulario de pago';
    v_body := 'Todavía no recibimos tu formulario del verano. '
      || case when v_open then 'Envíalo antes del ' || v_when || '. Si no lo envías, sales de la lista, salvo que tu curso se abra con carta.'
              else 'El plazo ya venció. Si todavía quieres llevar tus cursos, escríbele hoy mismo al tercio estudiantil.' end;
  else
    v_title := 'Corrige tu formulario de pago';
    v_body := 'Entra al mismo enlace del formulario y edita tu respuesta cuanto antes. Si no la corriges, sales de la lista, salvo que tu curso se abra con carta.';
  end if;

  for r in select x.student_id, left(nullif(trim(x.detail), ''), 400) as detail from jsonb_to_recordset(p_rows) x(student_id uuid, detail text) loop
    perform public.notify(array[r.student_id], 'sondeo', v_title, concat_ws(' ', r.detail, v_body), '/verano');
  end loop;

  if not exists (select 1 from public.telegram_reachable() t
                  where t.student_id in (select x.student_id from jsonb_to_recordset(p_rows) x(student_id uuid))) then
    return 0;
  end if;
  -- El texto no lleva datos del alumno: lo que no coincide se ve al entrar a SICHA
  insert into public.telegram_avisos (period_id, tipo, estado, enviar_desde, texto)
  values (p_period_id, 'formulario_' || p_kind, 'enviando', now(),
    '<b>' || case p_kind when 'falta' then '📝 ' else '✏️ ' end || v_title || '</b>' || E'\n\n' || v_body || E'\n\n'
    || case p_kind when 'falta' then 'Ábrelo desde' else 'Mira qué no coincide en la campanita de' end || ' https://sicha-dkv.pages.dev')
  returning id into v_aviso;
  insert into public.telegram_entregas (aviso_id, chat_id)
  select v_aviso, t.chat_id from public.telegram_reachable() t
   where t.student_id in (select x.student_id from jsonb_to_recordset(p_rows) x(student_id uuid));
  get diagnostics n = row_count;
  return n;
end $$;

-- El último aviso de cada tipo por Telegram: cuántos llegaron, cuántos fallaron y cuántos siguen en camino
create function public.summer_form_notices(p_period_id uuid)
returns table (kind text, sent_at timestamptz, delivered bigint, failed bigint, waiting bigint)
language sql stable security definer set search_path = ''
as $$
  select distinct on (a.tipo) replace(a.tipo, 'formulario_', ''), a.created_at, e.ok, e.mal, e.total - e.ok - e.mal
    from public.telegram_avisos a
    cross join lateral (select count(*) total, count(*) filter (where estado = 'enviado') ok, count(*) filter (where estado = 'fallido') mal
                          from public.telegram_entregas where aviso_id = a.id) e
   where public.is_admin() and a.period_id = p_period_id and a.tipo in ('formulario_falta', 'formulario_corregir')
   order by a.tipo, a.id desc
$$;

revoke execute on function public.telegram_link_code(), public.my_telegram_status(), public.telegram_unlink(), public.telegram_vincular(bigint, text),
  public.telegram_reachable(), public.telegram_reachable_students(), public.notify_summer_form(uuid, text, jsonb), public.summer_form_notices(uuid)
  from public, anon, authenticated;
grant execute on function public.telegram_link_code(), public.my_telegram_status(), public.telegram_unlink(),
  public.telegram_reachable_students(), public.notify_summer_form(uuid, text, jsonb), public.summer_form_notices(uuid) to authenticated;
grant execute on function public.telegram_vincular(bigint, text) to service_role;
