-- =====================================================================
-- SICHA · 03 · Periodos académicos, datos de alumnos, deudas y exámenes
-- =====================================================================

-- ---------- Periodos ----------
create table public.academic_periods (
  id                       uuid primary key default gen_random_uuid(),
  code                     text not null unique,   -- 2026-1, 2026-3 (verano)...
  type                     public.period_type not null,
  name                     text not null,
  state                    public.period_state not null default 'configuracion',
  starts_on                date,
  ends_on                  date,
  -- Sondeo de verano: fecha y hora límite. Pasada esta hora no se aceptan cambios.
  survey_closes_at         timestamptz,
  default_min_interested   smallint not null default 15 check (default_min_interested > 0),
  default_section_capacity smallint not null default 40 check (default_section_capacity > 0),
  max_courses_per_student  smallint not null default 2  check (max_courses_per_student > 0),
  is_active                boolean not null default false,
  created_at               timestamptz not null default now()
);
-- Un solo periodo activo por tipo
create unique index academic_periods_one_active
  on public.academic_periods (type) where is_active;

create table public.period_state_history (
  id         bigint generated always as identity primary key,
  period_id  uuid not null references public.academic_periods (id) on delete cascade,
  from_state public.period_state,
  to_state   public.period_state not null,
  changed_by uuid references public.profiles (id),
  comment    text,
  created_at timestamptz not null default now()
);
create index period_state_history_period_idx on public.period_state_history (period_id);

create or replace function public.log_period_state()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.state is distinct from old.state then
    insert into public.period_state_history (period_id, from_state, to_state, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.state end, new.state, auth.uid());
  end if;
  return new;
end $$;
create trigger academic_periods_state_log
  after insert or update of state on public.academic_periods
  for each row execute function public.log_period_state();

-- ¿El sondeo de este periodo acepta cambios ahora mismo?
create or replace function public.survey_is_open(p_period_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select state = 'sondeo_abierto' and (survey_closes_at is null or now() < survey_closes_at)
    from public.academic_periods where id = p_period_id
  ), false)
$$;

-- ---------- Datos académicos del alumno (vienen del Excel del admin) ----------
-- Clave = código del alumno, para poder cargar el Excel aunque el alumno
-- todavía no se haya registrado en SICHA.
create table public.student_records (
  student_code           text primary key check (student_code = upper(trim(student_code))),
  school_id              uuid not null references public.schools (id),
  total_credits_approved smallint not null check (total_credits_approved >= 0),
  last_period_code       text,
  last_period_credits    smallint,
  source                 text not null default 'excel',
  updated_at             timestamptz not null default now(),
  updated_by             uuid references public.profiles (id)
);
create index student_records_school_idx on public.student_records (school_id);

-- Notas por periodo: se guardan para estimar turnos de matrícula a futuro.
create table public.student_period_grades (
  student_code     text not null,
  period_code      text not null,
  credits_approved smallint,
  weighted_average numeric(4,2) check (weighted_average between 0 and 20),
  source           text not null default 'excel',
  imported_at      timestamptz not null default now(),
  primary key (student_code, period_code)
);

-- Rangos de promedio -> créditos máximos que puede llevar
create table public.gpa_ranges (
  code        text primary key,
  label       text not null,
  min_gpa     numeric(4,2) not null,
  max_gpa     numeric(4,2) not null,
  max_credits smallint not null
);

-- ---------- Deudas ----------
create table public.debtors (
  id            uuid primary key default gen_random_uuid(),
  student_code  text not null,
  concept       text not null,
  amount        numeric(10,2) not null check (amount >= 0),
  currency      text not null default 'PEN',
  is_active     boolean not null default true,
  registered_at timestamptz not null default now(),
  cleared_at    timestamptz,
  notes         text
);
create index debtors_code_idx on public.debtors (student_code) where is_active;

-- ---------- Banco de exámenes ----------
create table public.exam_types (
  code       text primary key,
  label      text not null,
  sort_order smallint not null
);

create table public.exam_bank (
  id          uuid primary key default gen_random_uuid(),
  period_code text not null,
  course_id   uuid not null references public.courses (id),
  exam_type   text not null references public.exam_types (code),
  file_path   text not null,        -- ruta en Supabase Storage
  file_name   text not null,
  mime_type   text not null,
  file_size   bigint,
  uploaded_by uuid references public.profiles (id),
  uploaded_at timestamptz not null default now(),
  is_active   boolean not null default true
);
create index exam_bank_course_idx on public.exam_bank (course_id);

-- ---------- Contexto académico del alumno conectado ----------
-- Créditos = los del Excel + los que declaró del último ciclo en el sondeo
-- (porque el Excel suele llegar con un ciclo de retraso).
create or replace function public.relative_cycle_for(p_school_id uuid, p_credits int)
returns smallint language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select cycle from public.relative_cycle_ranges
    where school_id = p_school_id and p_credits between min_credits and max_credits
    order by cycle limit 1), 1)::smallint
$$;

-- ---------- RLS ----------
alter table public.academic_periods      enable row level security;
alter table public.period_state_history  enable row level security;
alter table public.student_records       enable row level security;
alter table public.student_period_grades enable row level security;
alter table public.gpa_ranges            enable row level security;
alter table public.debtors               enable row level security;
alter table public.exam_types            enable row level security;
alter table public.exam_bank             enable row level security;

create policy periods_read on public.academic_periods for select to authenticated using (true);
create policy periods_admin on public.academic_periods for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy period_history_read on public.period_state_history for select to authenticated
  using ((select public.is_staff()));

-- Datos personales: el alumno ve solo lo suyo; el personal ve todo; escribe el admin.
create policy student_records_read on public.student_records for select to authenticated
  using (student_code = (select public.my_code()) or (select public.is_staff()));
create policy student_records_admin on public.student_records for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy grades_read on public.student_period_grades for select to authenticated
  using (student_code = (select public.my_code()) or (select public.is_admin()));
create policy grades_admin on public.student_period_grades for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy gpa_ranges_read on public.gpa_ranges for select to authenticated using (true);
create policy gpa_ranges_admin on public.gpa_ranges for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy debtors_read on public.debtors for select to authenticated
  using (student_code = (select public.my_code()) or (select public.is_admin()));
create policy debtors_admin on public.debtors for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy exam_types_read on public.exam_types for select to authenticated using (true);
create policy exam_types_admin on public.exam_types for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy exam_bank_read on public.exam_bank for select to authenticated using (is_active);
create policy exam_bank_manage on public.exam_bank for all to authenticated
  using ((select public.my_role()) in ('dept_head','director','dean','admin'))
  with check ((select public.my_role()) in ('dept_head','director','dean','admin'));
