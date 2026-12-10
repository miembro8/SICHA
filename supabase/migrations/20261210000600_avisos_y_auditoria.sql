-- =====================================================================
-- SICHA · 06 · Notificaciones (dentro de la app), anuncios y auditoría
-- =====================================================================
-- Todo gratuito: las notificaciones viven en la base y llegan por Supabase
-- Realtime. (Si luego se integra Telegram, se lee de esta misma tabla.)

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null,          -- sondeo, demanda, horario, solicitud, propuesta, sistema
  title      text not null,
  body       text,
  link       text,                   -- ruta dentro de la app
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.announcements (
  id            uuid primary key default gen_random_uuid(),
  period_id     uuid references public.academic_periods (id) on delete set null,
  title         text not null,
  body          text not null,
  audience_role public.user_role,                     -- null = todos
  school_id     uuid references public.schools (id),  -- null = ambas escuelas
  is_pinned     boolean not null default false,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz
);
create index announcements_period_idx on public.announcements (period_id);

-- Enviar una notificación a varios usuarios (uso interno)
create or replace function public.notify(p_user_ids uuid[], p_kind text, p_title text, p_body text default null, p_link text default null)
returns void language sql security definer set search_path = ''
as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select distinct u, p_kind, p_title, p_body, p_link from unnest(p_user_ids) u where u is not null
$$;
revoke execute on function public.notify(uuid[], text, text, text, text) from public, anon, authenticated;

-- Aviso automático cuando un curso de verano alcanza el mínimo
create or replace function public.notify_summer_minimum()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_min int;
  v_course text;
begin
  if new.interested <= coalesce(old.interested, 0) then return new; end if;

  select coalesce(scs.min_interested, ap.default_min_interested), c.code || ' ' || c.name
    into v_min, v_course
  from public.academic_periods ap
  join public.courses c on c.id = new.course_id
  left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = c.id
  where ap.id = new.period_id;

  if new.interested = v_min then
    perform public.notify(
      array(select ss.student_id from public.summer_selections sel
            join public.summer_surveys ss on ss.id = sel.survey_id
            where ss.period_id = new.period_id and sel.course_id = new.course_id),
      'demanda', 'Curso con demanda mínima',
      v_course || ' alcanzó ' || v_min || ' interesados. La apertura aún depende de la facultad.',
      '/verano');
  end if;
  return new;
end $$;

create trigger summer_demand_minimum
  after insert or update of interested on public.summer_demand_counts
  for each row execute function public.notify_summer_minimum();

-- ---------- Auditoría genérica ----------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  table_name text not null,
  row_id     text,
  action     text not null,      -- INSERT / UPDATE / DELETE
  old_data   jsonb,
  new_data   jsonb,
  actor_id   uuid,
  created_at timestamptz not null default now()
);
create index audit_log_table_row_idx on public.audit_log (table_name, row_id);
create index audit_log_created_idx   on public.audit_log (created_at desc);

create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_log (table_name, row_id, action, old_data, new_data, actor_id)
  values (
    tg_table_name,
    coalesce(case when tg_op <> 'DELETE' then to_jsonb(new) ->> 'id' end, to_jsonb(old) ->> 'id'),
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid()
  );
  return null;
end $$;

-- Tablas cuyos cambios deben quedar registrados
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','courses','plan_courses','plan_prerequisites','relative_cycle_ranges',
    'academic_periods','student_records','sections','section_slots',
    'summer_course_settings','change_requests','schedule_proposals','debtors'
  ] loop
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- ---------- RLS ----------
alter table public.notifications enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_log     enable row level security;

create policy notifications_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
-- El usuario solo puede marcar como leída
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy announcements_read on public.announcements for select to authenticated
  using ((select public.is_admin())
         or ((audience_role is null or audience_role = (select public.my_role()))
             and (school_id is null or school_id = (select public.my_school_id()))
             and (expires_at is null or expires_at > now())));
create policy announcements_admin on public.announcements for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy audit_admin on public.audit_log for select to authenticated
  using ((select public.is_admin()));

alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.announcements;
