-- =====================================================================
-- SICHA · 05 · Ciclo regular: aulas, secciones, horarios, propuestas
-- =====================================================================
-- Antes: `reference_schedules` era texto plano sin periodo; las secciones
-- y ofertas estaban en tablas separadas casi vacías.
-- Ahora un solo modelo sirve para el historial y para el horario vigente:
--   sections      = curso + periodo + sección (A, B, ...) + docente
--   section_slots = bloques de horario de cada sección (día, hora, aula)
-- Un periodo pasado ES el horario histórico.

create table public.classrooms (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  capacity  smallint,
  type      public.classroom_type not null default 'Teoria',
  is_active boolean not null default true
);

create table public.sections (
  id           uuid primary key default gen_random_uuid(),
  period_id    uuid not null references public.academic_periods (id) on delete cascade,
  course_id    uuid not null references public.courses (id),
  code         text not null,                         -- A, B, M, ...
  teacher_id   uuid references public.profiles (id),  -- si el docente ya tiene cuenta
  teacher_name text,                                  -- nombre tal como viene del horario
  capacity     smallint not null default 40 check (capacity > 0),
  is_open      boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (period_id, course_id, code)
);
create index sections_course_idx  on public.sections (course_id);
create index sections_teacher_idx on public.sections (teacher_id);

create table public.section_slots (
  id           uuid primary key default gen_random_uuid(),
  section_id   uuid not null references public.sections (id) on delete cascade,
  day_of_week  smallint not null check (day_of_week between 1 and 7),  -- 1 = lunes
  start_time   time not null,
  end_time     time not null,
  classroom_id uuid references public.classrooms (id),
  category     public.slot_category not null default 'Teoria',
  -- Docente del bloque solo si es distinto al de la sección (ej. otro docente en práctica)
  teacher_id   uuid references public.profiles (id),
  teacher_name text,
  check (start_time < end_time)
);
create index section_slots_section_idx   on public.section_slots (section_id);
create index section_slots_classroom_idx on public.section_slots (classroom_id, day_of_week);

-- ---------- Vista plana para el calendario ----------
create view public.v_schedule with (security_invoker = true) as
select
  s.period_id,
  ap.code                                 as period_code,
  ap.type                                 as period_type,
  s.id                                    as section_id,
  s.code                                  as section_code,
  c.id                                    as course_id,
  c.code                                  as course_code,
  c.name                                  as course_name,
  c.credits,
  coalesce(sl.teacher_id, s.teacher_id)   as teacher_id,
  coalesce(sp.full_name, sl.teacher_name, p.full_name, s.teacher_name) as teacher_name,
  sl.id                                   as slot_id,
  sl.day_of_week,
  sl.start_time,
  sl.end_time,
  sl.category,
  cr.id                                   as classroom_id,
  cr.name                                 as classroom_name
from public.sections s
join public.academic_periods ap on ap.id = s.period_id
join public.courses c           on c.id = s.course_id
left join public.profiles p     on p.id = s.teacher_id
left join public.section_slots sl on sl.section_id = s.id
left join public.profiles sp    on sp.id = sl.teacher_id
left join public.classrooms cr  on cr.id = sl.classroom_id;

-- ---------- Detección de cruces ----------
-- Devuelve con qué choca un bloque propuesto: misma aula a la misma hora,
-- o mismo docente a la misma hora. Se usa para alertar al docente y al admin.
create or replace function public.slot_conflicts(
  p_period_id   uuid,
  p_day         smallint,
  p_start       time,
  p_end         time,
  p_classroom   uuid default null,
  p_teacher_id  uuid default null,
  p_teacher_name text default null,
  p_ignore_sections uuid[] default '{}'
)
returns table (
  conflict_type text, section_id uuid, course_code text, section_code text,
  day_of_week smallint, start_time time, end_time time, classroom_name text, teacher_name text
)
language sql stable security definer set search_path = ''
as $$
  select
    case
      when p_classroom is not null and sl.classroom_id = p_classroom then 'aula_ocupada'
      else 'docente_ocupado'
    end,
    s.id, c.code, s.code, sl.day_of_week, sl.start_time, sl.end_time, cr.name,
    coalesce(pr.full_name, sl.teacher_name, s.teacher_name)
  from public.section_slots sl
  join public.sections s on s.id = sl.section_id
  join public.courses c  on c.id = s.course_id
  left join public.classrooms cr on cr.id = sl.classroom_id
  left join public.profiles pr   on pr.id = coalesce(sl.teacher_id, s.teacher_id)
  where s.period_id = p_period_id
    and sl.day_of_week = p_day
    and public.timerange(sl.start_time, sl.end_time) && public.timerange(p_start, p_end)
    and not (s.id = any (p_ignore_sections))
    and (
      (p_classroom is not null and sl.classroom_id = p_classroom)
      or (p_teacher_id is not null and coalesce(sl.teacher_id, s.teacher_id) = p_teacher_id)
      or (p_teacher_name is not null
          and upper(trim(coalesce(sl.teacher_name, s.teacher_name))) = upper(trim(p_teacher_name)))
    )
$$;

-- ---------- Versiones publicadas del horario ----------
create table public.schedule_versions (
  id           uuid primary key default gen_random_uuid(),
  period_id    uuid not null references public.academic_periods (id) on delete cascade,
  version      int not null,
  note         text,
  snapshot     jsonb not null,          -- copia completa del horario publicado
  published_by uuid references public.profiles (id),
  published_at timestamptz not null default now(),
  unique (period_id, version)
);

-- ---------- Propuestas de horario del docente ----------
-- Cadena: docente -> jefe de departamento -> director de escuela -> decano.
-- El admin puede ver y actuar en cualquier etapa.
create type public.proposal_status as enum
  ('borrador', 'pendiente_jefe', 'pendiente_director', 'pendiente_decano', 'aprobada', 'rechazada');

create table public.schedule_proposals (
  id            uuid primary key default gen_random_uuid(),
  period_id     uuid not null references public.academic_periods (id) on delete cascade,
  teacher_id    uuid not null references public.profiles (id),
  school_id     uuid references public.schools (id),        -- qué director la revisa
  department_id uuid references public.departments (id),    -- qué jefe la revisa
  status        public.proposal_status not null default 'borrador',
  version       int not null default 1,
  parent_id     uuid references public.schedule_proposals (id),
  note          text,
  submitted_at  timestamptz,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index schedule_proposals_teacher_idx on public.schedule_proposals (teacher_id);
create index schedule_proposals_status_idx  on public.schedule_proposals (status);

create table public.proposal_slots (
  id           uuid primary key default gen_random_uuid(),
  proposal_id  uuid not null references public.schedule_proposals (id) on delete cascade,
  section_id   uuid not null references public.sections (id),
  day_of_week  smallint not null check (day_of_week between 1 and 7),
  start_time   time not null,
  end_time     time not null,
  classroom_id uuid references public.classrooms (id),
  category     public.slot_category not null default 'Teoria',
  check (start_time < end_time)
);
create index proposal_slots_proposal_idx on public.proposal_slots (proposal_id);

create table public.approval_log (
  id          bigint generated always as identity primary key,
  proposal_id uuid not null references public.schedule_proposals (id) on delete cascade,
  actor_id    uuid references public.profiles (id),
  actor_role  public.user_role,
  action      text not null,   -- enviar / aprobar / devolver / rechazar
  from_status public.proposal_status,
  to_status   public.proposal_status not null,
  comment     text,
  created_at  timestamptz not null default now()
);
create index approval_log_proposal_idx on public.approval_log (proposal_id);

-- ¿Puedo ver esta propuesta?
create or replace function public.can_see_proposal(p public.schedule_proposals)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case public.my_role()
    when 'admin'     then true
    when 'dean'      then p.status <> 'borrador'
    when 'director'  then p.status <> 'borrador' and p.school_id = public.my_school_id()
    when 'dept_head' then p.status <> 'borrador' and p.department_id = public.my_department_id()
    when 'teacher'   then p.teacher_id = auth.uid()
    else false end
    or p.teacher_id = auth.uid()
$$;

-- ---------- Solicitudes de cambio de los alumnos ----------
-- Individuales. Las que piden exactamente lo mismo se agrupan (misma
-- `proposal_key`) para que el docente vea cuál cambio se pide más.
create type public.change_request_type   as enum ('mover_horario', 'cambiar_aula', 'cambiar_docente', 'otro');
create type public.change_request_status as enum ('pendiente', 'en_revision', 'aprobada', 'rechazada', 'en_conflicto');

create table public.change_requests (
  id                 uuid primary key default gen_random_uuid(),
  period_id          uuid not null references public.academic_periods (id) on delete cascade,
  student_id         uuid not null references public.profiles (id) on delete cascade,
  section_id         uuid not null references public.sections (id) on delete cascade,
  slot_id            uuid references public.section_slots (id) on delete set null,  -- bloque a cambiar
  request_type       public.change_request_type not null,
  proposed_day       smallint check (proposed_day between 1 and 7),
  proposed_start     time,
  proposed_end       time,
  proposed_classroom uuid references public.classrooms (id),
  details            text,              -- texto libre para 'cambiar_docente' / 'otro'
  reason             text not null,     -- justificación
  proposal_key       text not null,     -- se calcula en el trigger de abajo
  status             public.change_request_status not null default 'pendiente',
  reviewer_comment   text,
  resolved_by        uuid references public.profiles (id),
  resolved_at        timestamptz,
  created_at         timestamptz not null default now(),
  check (proposed_start is null or proposed_end is null or proposed_start < proposed_end),
  unique (student_id, proposal_key)    -- un alumno no apoya dos veces lo mismo
);
create index change_requests_section_idx on public.change_requests (section_id, status);
create index change_requests_key_idx on public.change_requests (proposal_key);

-- Huella de "qué se pide": dos alumnos que piden exactamente lo mismo comparten clave
create or replace function public.set_change_request_key()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.proposal_key := md5(concat_ws('|', new.section_id, new.request_type, new.proposed_day,
    new.proposed_start, new.proposed_end, new.proposed_classroom, lower(trim(new.details))));
  return new;
end $$;
create trigger change_requests_key before insert or update on public.change_requests
  for each row execute function public.set_change_request_key();

-- Demanda de cambios: por sección, cada propuesta distinta con sus apoyos.
-- rank = 1 es la más pedida (la que SICHA sugiere). has_competitors indica que
-- hay otras propuestas pendientes distintas para la misma sección.
create view public.v_change_demand with (security_invoker = true) as
with g as (
  select
    cr.period_id, cr.section_id, cr.proposal_key, cr.request_type,
    cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom,
    min(cr.details)          as details,
    count(*)::int            as supporters,
    min(cr.created_at)       as first_request_at,
    array_agg(cr.reason order by cr.created_at) as reasons
  from public.change_requests cr
  where cr.status in ('pendiente', 'en_revision', 'en_conflicto')
  group by cr.period_id, cr.section_id, cr.proposal_key, cr.request_type,
           cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom
)
select
  g.*,
  s.code   as section_code,
  c.code   as course_code,
  c.name   as course_name,
  s.teacher_id,
  rank() over (partition by g.section_id order by g.supporters desc, g.first_request_at) as rank,
  count(*) over (partition by g.section_id) > 1 as has_competitors
from g
join public.sections s on s.id = g.section_id
join public.courses c  on c.id = s.course_id;
-- Quién ve qué lo decide el RLS de change_requests (docente de la sección y directivos).

-- ---------- Horarios guardados del alumno ----------
create table public.saved_schedules (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  period_id  uuid not null references public.academic_periods (id) on delete cascade,
  name       text not null default 'Mi horario',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index saved_schedules_one_default
  on public.saved_schedules (student_id, period_id) where is_default;

create table public.saved_schedule_sections (
  saved_schedule_id uuid not null references public.saved_schedules (id) on delete cascade,
  section_id        uuid not null references public.sections (id) on delete cascade,
  primary key (saved_schedule_id, section_id)
);

-- ---------- RLS ----------
alter table public.classrooms              enable row level security;
alter table public.sections                enable row level security;
alter table public.section_slots           enable row level security;
alter table public.schedule_versions       enable row level security;
alter table public.schedule_proposals      enable row level security;
alter table public.proposal_slots          enable row level security;
alter table public.approval_log            enable row level security;
alter table public.change_requests         enable row level security;
alter table public.saved_schedules         enable row level security;
alter table public.saved_schedule_sections enable row level security;

do $$
declare t text;
begin
  foreach t in array array['classrooms','sections','section_slots','schedule_versions'] loop
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (true)', t);
    execute format('create policy %1$s_admin on public.%1$s for all to authenticated
                    using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;

-- Propuestas: lectura según la cadena; el docente edita solo su borrador.
-- Los cambios de estado van por transition_proposal().
create policy proposals_read on public.schedule_proposals for select to authenticated
  using (public.can_see_proposal(schedule_proposals));
create policy proposals_teacher_insert on public.schedule_proposals for insert to authenticated
  with check (teacher_id = (select auth.uid()) and status = 'borrador'
              and (select public.my_role()) in ('teacher','dept_head','director','dean','admin'));
create policy proposals_teacher_update on public.schedule_proposals for update to authenticated
  using (teacher_id = (select auth.uid()) and status = 'borrador')
  with check (teacher_id = (select auth.uid()) and status = 'borrador');
create policy proposals_teacher_delete on public.schedule_proposals for delete to authenticated
  using (teacher_id = (select auth.uid()) and status = 'borrador');

create policy proposal_slots_read on public.proposal_slots for select to authenticated
  using (exists (select 1 from public.schedule_proposals p where p.id = proposal_id));
create policy proposal_slots_write on public.proposal_slots for all to authenticated
  using (exists (select 1 from public.schedule_proposals p
                 where p.id = proposal_id and p.teacher_id = (select auth.uid()) and p.status = 'borrador'))
  with check (exists (select 1 from public.schedule_proposals p
                 where p.id = proposal_id and p.teacher_id = (select auth.uid()) and p.status = 'borrador'));

create policy approval_log_read on public.approval_log for select to authenticated
  using (exists (select 1 from public.schedule_proposals p where p.id = proposal_id));

-- Solicitudes: el alumno ve las suyas; docente de la sección y directivos ven todas.
-- Se crean con submit_change_request() y se resuelven con resolve_change_group().
create policy change_requests_read on public.change_requests for select to authenticated
  using (student_id = (select auth.uid())
         or (select public.my_role()) in ('dept_head','director','dean','admin')
         or exists (select 1 from public.sections s
                    where s.id = section_id and s.teacher_id = (select auth.uid())));
create policy change_requests_withdraw on public.change_requests for delete to authenticated
  using (student_id = (select auth.uid()) and status = 'pendiente');

create policy saved_schedules_own on public.saved_schedules for all to authenticated
  using (student_id = (select auth.uid())) with check (student_id = (select auth.uid()));
create policy saved_sections_own on public.saved_schedule_sections for all to authenticated
  using (exists (select 1 from public.saved_schedules ss
                 where ss.id = saved_schedule_id and ss.student_id = (select auth.uid())))
  with check (exists (select 1 from public.saved_schedules ss
                 where ss.id = saved_schedule_id and ss.student_id = (select auth.uid())));
