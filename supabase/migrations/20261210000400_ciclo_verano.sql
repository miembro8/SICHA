-- =====================================================================
-- SICHA · 04 · Ciclo de verano: sondeo de demanda
-- =====================================================================
-- Reglas:
--   * Máximo 2 cursos por alumno (estricto).
--   * El alumno puede cambiar su selección hasta la hora de cierre.
--   * Mínimo de interesados configurable por curso (por defecto el del periodo, 15).
--   * 40 alumnos por sección.
--   * No hay lista oficial de cursos aprobados: el alumno DECLARA sus
--     prerrequisitos. Si declara que no aprobó uno, no puede elegir el curso.

-- Configuración por curso (la pone el admin). Si no hay fila, se usan los
-- valores por defecto del periodo.
create type public.summer_course_status as enum ('en_sondeo', 'confirmado', 'descartado');

create table public.summer_course_settings (
  period_id        uuid not null references public.academic_periods (id) on delete cascade,
  course_id        uuid not null references public.courses (id),
  min_interested   smallint check (min_interested > 0),
  section_capacity smallint check (section_capacity > 0),
  status           public.summer_course_status not null default 'en_sondeo',
  sections_opened  smallint,
  note             text,
  updated_by       uuid references public.profiles (id),
  updated_at       timestamptz not null default now(),
  primary key (period_id, course_id)
);

create table public.summer_surveys (
  id                       uuid primary key default gen_random_uuid(),
  period_id                uuid not null references public.academic_periods (id) on delete cascade,
  student_id               uuid not null references public.profiles (id) on delete cascade,
  -- Créditos del último ciclo que aún no figuran en el Excel (declarados)
  declared_recent_credits  smallint not null default 0 check (declared_recent_credits between 0 and 40),
  submitted_at             timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (period_id, student_id)
);
create index summer_surveys_student_idx on public.summer_surveys (student_id);

create table public.summer_selections (
  id           uuid primary key default gen_random_uuid(),
  survey_id    uuid not null references public.summer_surveys (id) on delete cascade,
  course_id    uuid not null references public.courses (id),
  priority     smallint not null check (priority between 1 and 2),  -- máx. 2 cursos
  has_failed   boolean not null default false,  -- ¿ya lo desaprobó antes?
  failed_count smallint not null default 0,
  created_at   timestamptz not null default now(),
  unique (survey_id, course_id),
  unique (survey_id, priority)
);
create index summer_selections_course_idx on public.summer_selections (course_id);

-- Lo que el alumno declaró sobre cada prerrequisito (queda para auditoría)
create table public.summer_selection_prereqs (
  selection_id      uuid not null references public.summer_selections (id) on delete cascade,
  prerequisite_id   uuid not null references public.courses (id),
  declared_approved boolean not null,
  primary key (selection_id, prerequisite_id)
);

-- ---------- Contador de demanda (tabla pública, sin datos personales) ----------
-- Se mantiene con un trigger. Es lo que escucha el panel en tiempo real.
create table public.summer_demand_counts (
  period_id  uuid not null references public.academic_periods (id) on delete cascade,
  course_id  uuid not null references public.courses (id),
  interested int  not null default 0 check (interested >= 0),
  updated_at timestamptz not null default now(),
  primary key (period_id, course_id)
);

create or replace function public.bump_summer_demand()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_period uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') then
    select period_id into v_period from public.summer_surveys where id = new.survey_id;
    insert into public.summer_demand_counts (period_id, course_id, interested)
    values (v_period, new.course_id, 1)
    on conflict (period_id, course_id)
    do update set interested = public.summer_demand_counts.interested + 1, updated_at = now();
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    select period_id into v_period from public.summer_surveys where id = old.survey_id;
    update public.summer_demand_counts
       set interested = greatest(interested - 1, 0), updated_at = now()
     where period_id = v_period and course_id = old.course_id;
  end if;
  return null;
end $$;

create trigger summer_selections_demand
  after insert or delete or update of course_id on public.summer_selections
  for each row execute function public.bump_summer_demand();

-- ---------- Demanda (corrige el error anterior: ahora cuenta solo el periodo) ----------
create view public.v_summer_demand with (security_invoker = true) as
with counts as (
  select period_id, course_id, interested from public.summer_demand_counts
)
select
  ap.id                                                       as period_id,
  c.id                                                        as course_id,
  c.code                                                      as course_code,
  c.name                                                      as course_name,
  c.credits,
  coalesce(ct.interested, 0)                                  as interested,
  coalesce(scs.min_interested, ap.default_min_interested)     as min_interested,
  coalesce(scs.section_capacity, ap.default_section_capacity) as section_capacity,
  case
    when coalesce(ct.interested, 0) <  coalesce(scs.min_interested, ap.default_min_interested) then 'insuficiente'
    when coalesce(ct.interested, 0) =  coalesce(scs.min_interested, ap.default_min_interested) then 'minimo_alcanzado'
    else 'superior_al_minimo'
  end                                                         as demand_status,
  ceil(coalesce(ct.interested, 0)::numeric
       / coalesce(scs.section_capacity, ap.default_section_capacity))::int as projected_sections,
  coalesce(scs.status, 'en_sondeo')                           as course_status
from public.academic_periods ap
join counts ct                 on ct.period_id = ap.id
join public.courses c          on c.id = ct.course_id
left join public.summer_course_settings scs
       on scs.period_id = ap.id and scs.course_id = c.id
where ap.type = 'verano'
union all
-- Cursos configurados por el admin que aún no tienen interesados
select ap.id, c.id, c.code, c.name, c.credits, 0,
       coalesce(scs.min_interested, ap.default_min_interested),
       coalesce(scs.section_capacity, ap.default_section_capacity),
       'insuficiente', 0, scs.status
from public.summer_course_settings scs
join public.academic_periods ap on ap.id = scs.period_id
join public.courses c on c.id = scs.course_id
where not exists (
  select 1 from public.summer_demand_counts d
  where d.period_id = scs.period_id and d.course_id = scs.course_id);

-- ---------- RLS ----------
alter table public.summer_course_settings   enable row level security;
alter table public.summer_surveys           enable row level security;
alter table public.summer_selections        enable row level security;
alter table public.summer_selection_prereqs enable row level security;
alter table public.summer_demand_counts     enable row level security;

create policy demand_read on public.summer_demand_counts for select to authenticated using (true);

create policy scs_read on public.summer_course_settings for select to authenticated using (true);
create policy scs_admin on public.summer_course_settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- El alumno solo LEE su sondeo; escribe a través de submit_summer_survey().
create policy surveys_read on public.summer_surveys for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_staff()));
create policy selections_read on public.summer_selections for select to authenticated
  using ((select public.is_staff()) or exists (
    select 1 from public.summer_surveys s where s.id = survey_id and s.student_id = (select auth.uid())));
create policy selection_prereqs_read on public.summer_selection_prereqs for select to authenticated
  using ((select public.is_staff()) or exists (
    select 1 from public.summer_selections sel
    join public.summer_surveys s on s.id = sel.survey_id
    where sel.id = selection_id and s.student_id = (select auth.uid())));

-- Tiempo real para el panel de demanda
alter publication supabase_realtime add table public.summer_demand_counts;
