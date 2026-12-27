-- SICHA · Botón de mantenimiento (Helfer, 27 dic)
-- El admin pausa y reanuda SICHA. Durante la pausa:
--   · la base rechaza cualquier cambio de estudiantes y secretaría; el admin sigue trabajando
--   · nada se cierra solo por fecha; si una fecha venció, el admin pone otra al reanudar
--   · los avisos de Telegram se guardan, y al reanudar el admin decide si salen
--   · Telegram avisa cuando empieza y cuando termina el mantenimiento
-- Las tareas de la base (minuteros) y el bot no tienen usuario, así que el bloqueo no las toca.

create table public.maintenance (
  id         boolean primary key default true check (id),
  is_on      boolean not null default false,
  message    text check (length(message) <= 200),
  started_at timestamptz
);
insert into public.maintenance default values;

alter table public.maintenance enable row level security;
revoke all on public.maintenance from public, anon, authenticated;
grant select on public.maintenance to authenticated, service_role;
create policy maintenance_read on public.maintenance for select to authenticated using (true);
create trigger maintenance_audit after insert or update or delete on public.maintenance
  for each row execute function public.audit_row();

create function public.maintenance_on() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select is_on from public.maintenance), false) $$;

-- ---------- Bloqueo ----------
create function public.maintenance_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.maintenance_on() and auth.uid() is not null and not coalesce(public.is_admin(), false) then
    raise exception 'SICHA está en mantenimiento. Por ahora no se pueden hacer cambios.';
  end if;
  return null;
end $$;

-- Toda tabla nueva que escriban estudiantes o secretaría necesita este mismo trigger
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and c.relname not in ('maintenance', 'audit_log') and c.relname not like 'telegram\_%'
  loop
    execute format('create trigger a_maintenance_guard before insert or update or delete on public.%I
                    for each statement execute function public.maintenance_guard()', t);
  end loop;
end $$;

-- ---------- Telegram ----------
alter table public.telegram_avisos alter column period_id drop not null;   -- el mantenimiento no es de un periodo
alter table public.telegram_avisos drop constraint telegram_avisos_tipo_check;
alter table public.telegram_avisos add constraint telegram_avisos_tipo_check
  check (tipo in ('etapa', 'fecha', 'cursos', 'recordatorio', 'precio', 'docente', 'horario', 'precio_final',
                  'mantenimiento_inicio', 'mantenimiento_fin'));
alter table public.telegram_avisos add constraint telegram_avisos_periodo_check
  check (period_id is not null or tipo in ('mantenimiento_inicio', 'mantenimiento_fin'));

-- Un aviso guardado es uno pendiente con esta fecha: el bot solo toma los que ya cumplieron la suya
create function public.maintenance_hold_date() returns timestamptz
language sql immutable set search_path = ''
as $$ select '9999-01-01 00:00:00+00'::timestamptz $$;

do $do$
declare r record; def text; nuevo text;
begin
  for r in select * from (values
    ('telegram_anotar', $a$p_cursos, now() + p_espera)$a$,
     $b$p_cursos, case when public.maintenance_on() then public.maintenance_hold_date() else now() + p_espera end)$b$),
    ('telegram_minutero', $a$where p.limite > now() + interval '1 hour'$a$,
     $b$where not public.maintenance_on() and p.limite > now() + interval '1 hour'$b$),
    ('audit_label', $a$when p_table = 'announcements' then$a$,
     $b$when p_table = 'maintenance' then case when (d ->> 'is_on')::boolean then 'En mantenimiento' else 'SICHA abierta' end
    when p_table = 'announcements' then$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo', r.f; end if;
    execute nuevo;
  end loop;

  def := pg_get_functiondef('public.close_due_surveys'::regproc);
  nuevo := regexp_replace(def, '\nbegin\n', E'\nbegin\n  if public.maintenance_on() then return 0; end if;\n');
  if nuevo = def then raise exception 'close_due_surveys cambió: revisar el reemplazo'; end if;
  execute nuevo;
end $do$;

-- ---------- Fecha que venció durante la pausa ----------
create function public.maintenance_overdue()
returns table (period_id uuid, period_name text, state text, closes_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.name, p.state::text, p.limite
    from (select ap.id, ap.name, ap.state,
                 case ap.state::text
                   when 'sondeo_abierto'     then ap.survey_closes_at
                   when 'confirmacion_final' then ap.confirmation_closes_at
                   when 'confirmacion_pago'  then case when ap.payment_closed_at is null then ap.payment_closes_at end
                   -- Este plazo no cierra nada solo: importa si venció mientras los alumnos no podían entrar
                   when 'cursos_confirmados' then case when ap.change_closes_at > m.started_at then ap.change_closes_at end
                 end as limite
            from public.academic_periods ap, public.maintenance m
           where ap.type = 'verano' and ap.is_active and m.is_on) p
   where p.limite <= now()
$$;

-- ---------- Lo que usa el admin ----------
create function public.maintenance_status() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador puede ver esto'; end if;
  return jsonb_build_object(
    'overdue', (select to_jsonb(o) from public.maintenance_overdue() o limit 1),
    'held', (select coalesce(jsonb_agg(a.tipo order by a.id), '[]')
               from public.telegram_avisos a join public.academic_periods p on p.id = a.period_id and p.is_active
              where a.estado = 'pendiente' and a.enviar_desde = public.maintenance_hold_date()));
end $$;

create function public.start_maintenance(p_message text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_message text := nullif(trim(p_message), '');
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador puede poner SICHA en mantenimiento'; end if;
  if length(v_message) > 200 then raise exception 'El mensaje puede tener hasta 200 letras'; end if;

  update public.maintenance set is_on = true, message = v_message, started_at = now() where not is_on;
  if not found then raise exception 'SICHA ya está en mantenimiento'; end if;

  -- Lo que estaba por salir también espera
  update public.telegram_avisos set enviar_desde = public.maintenance_hold_date()
   where estado = 'pendiente' and period_id is not null;
  update public.telegram_avisos set estado = 'omitido' where estado = 'pendiente' and tipo = 'mantenimiento_fin';
  insert into public.telegram_avisos (tipo, enviar_desde, cambios)
  select 'mantenimiento_inicio', now(), jsonb_build_array(jsonb_build_object('mensaje', v_message))
    from public.telegram_config where modo <> 'apagado';
end $$;

-- p_closes_at: fecha nueva, solo si una venció durante la pausa
create function public.end_maintenance(p_send_notices boolean, p_closes_at timestamptz default null) returns void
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

  update public.maintenance set is_on = false, message = null, started_at = null;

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

revoke all on function
  public.maintenance_on(), public.maintenance_guard(), public.maintenance_hold_date(), public.maintenance_overdue(),
  public.maintenance_status(), public.start_maintenance(text), public.end_maintenance(boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.maintenance_status(), public.start_maintenance(text), public.end_maintenance(boolean, timestamptz)
  to authenticated;
