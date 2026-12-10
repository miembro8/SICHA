-- =====================================================================
-- SICHA · 02 · Catálogo de cursos, planes de estudio y ciclo relativo
-- =====================================================================
-- Antes: el ciclo estaba en `courses.cycle` y en `curriculum.cycle_in_plan`
-- (96 diferencias) y había dos tablas de prerrequisitos.
-- Ahora:
--   courses            = catálogo único (código, nombre, créditos).
--   study_plans        = un plan por escuela (EPIES, EPIEC); admite versiones.
--   plan_courses       = qué cursos tiene cada plan y en qué ciclo.
--   plan_prerequisites = prerrequisitos dentro de un plan (se exigen TODOS).
--   relative_cycle_ranges = rangos de créditos -> ciclo relativo, por escuela.

create table public.courses (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code = upper(trim(code))),
  name          text not null,
  credits       smallint not null check (credits between 0 and 12),
  department_id uuid references public.departments (id),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create index courses_department_idx on public.courses (department_id);

create table public.study_plans (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools (id),
  code       text not null unique,            -- ej. EPIES-2018
  name       text not null,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
-- Solo un plan vigente por escuela
create unique index study_plans_one_current
  on public.study_plans (school_id) where is_current;

create table public.plan_courses (
  plan_id          uuid not null references public.study_plans (id) on delete cascade,
  course_id        uuid not null references public.courses (id),
  cycle            smallint check (cycle between 1 and 12),  -- null = electivo sin ciclo fijo
  course_type      public.plan_course_type not null default 'obligatorio',
  credits_override smallint check (credits_override between 0 and 12),
  primary key (plan_id, course_id)
);
create index plan_courses_course_idx on public.plan_courses (course_id);

create table public.plan_prerequisites (
  plan_id         uuid not null,
  course_id       uuid not null,
  prerequisite_id uuid not null references public.courses (id),
  primary key (plan_id, course_id, prerequisite_id),
  foreign key (plan_id, course_id) references public.plan_courses (plan_id, course_id) on delete cascade,
  check (course_id <> prerequisite_id)
);
create index plan_prerequisites_prereq_idx on public.plan_prerequisites (prerequisite_id);

create table public.relative_cycle_ranges (
  school_id   uuid not null references public.schools (id),
  cycle       smallint not null,       -- 99 = egresado / fuera de rango
  min_credits smallint not null,
  max_credits smallint not null,
  primary key (school_id, cycle),
  check (min_credits <= max_credits),
  -- Los rangos de una misma escuela no pueden solaparse
  exclude using gist (school_id with =, int4range(min_credits, max_credits, '[]') with &&)
);

-- ---------- Vista cómoda: el plan "aplanado" ----------
create view public.v_plan_courses with (security_invoker = true) as
select
  sp.school_id,
  s.code                                   as school_code,
  sp.id                                    as plan_id,
  c.id                                     as course_id,
  c.code                                   as course_code,
  c.name                                   as course_name,
  coalesce(pc.credits_override, c.credits) as credits,
  pc.cycle,
  pc.course_type,
  c.department_id,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name) order by p.code)
    from public.plan_prerequisites pp
    join public.courses p on p.id = pp.prerequisite_id
    where pp.plan_id = pc.plan_id and pp.course_id = pc.course_id
  ), '[]'::jsonb)                          as prerequisites
from public.plan_courses pc
join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
join public.schools s      on s.id = sp.school_id
join public.courses c      on c.id = pc.course_id and c.is_active;

-- ---------- RLS: lectura para usuarios con sesión, escritura solo admin ----------
alter table public.courses               enable row level security;
alter table public.study_plans           enable row level security;
alter table public.plan_courses          enable row level security;
alter table public.plan_prerequisites    enable row level security;
alter table public.relative_cycle_ranges enable row level security;

do $$
declare t text;
begin
  foreach t in array array['courses','study_plans','plan_courses','plan_prerequisites','relative_cycle_ranges'] loop
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (true)', t);
    execute format('create policy %1$s_admin on public.%1$s for all to authenticated
                    using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;
