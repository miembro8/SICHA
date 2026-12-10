-- =====================================================================
-- SICHA · 01 · Base: extensiones, tipos, escuelas, departamentos, perfiles
-- =====================================================================
-- Reglas clave:
--   * Todos se registran como 'student'. Solo el admin cambia roles.
--   * Solo correos @uni.pe pueden registrarse.
--   * El perfil usa el mismo id que auth.users (sin columna auth_id aparte).

create extension if not exists btree_gist with schema extensions;

-- ---------- Tipos ----------
create type public.user_role as enum
  ('student', 'teacher', 'dept_head', 'director', 'dean', 'admin');

create type public.period_type as enum ('regular', 'verano');

create type public.period_state as enum (
  'configuracion',
  'sondeo_abierto', 'sondeo_cerrado',          -- verano
  'cursos_en_evaluacion', 'cursos_confirmados', -- verano
  'horarios_en_elaboracion',                    -- regular
  'horario_publicado',
  'cerrado'
);

create type public.plan_course_type as enum
  ('obligatorio', 'electivo', 'electivo_complementario');

create type public.slot_category as enum ('Teoria', 'Practica', 'Laboratorio');
create type public.classroom_type as enum ('Teoria', 'Laboratorio');

-- Rango de horas para detectar cruces (08:00-10:00 && 09:00-11:00)
create type public.timerange as range (subtype = time);

-- ---------- Organización ----------
create table public.schools (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,          -- EPIES / EPIEC
  name       text not null,
  created_at timestamptz not null default now()
);

create table public.departments (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  created_at timestamptz not null default now()
);

-- ---------- Perfiles ----------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null unique
                check (lower(email) like '%@uni.pe'),
  full_name     text not null,
  code          text unique,                 -- código UNI del alumno (ej. 20234107K)
  role          public.user_role not null default 'student',
  school_id     uuid references public.schools (id),     -- alumno / director
  department_id uuid references public.departments (id), -- docente / jefe
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);
create index profiles_school_idx on public.profiles (school_id);
create index profiles_department_idx on public.profiles (department_id);

-- ---------- Funciones de apoyo para RLS ----------
-- security definer para que las políticas no se llamen a sí mismas.
create or replace function public.my_role()
returns public.user_role language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = auth.uid() and is_active $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role = 'admin' from public.profiles where id = auth.uid() and is_active), false) $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role <> 'student' from public.profiles where id = auth.uid() and is_active), false) $$;

create or replace function public.my_school_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select school_id from public.profiles where id = auth.uid() $$;

create or replace function public.my_department_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select department_id from public.profiles where id = auth.uid() $$;

create or replace function public.my_code()
returns text language sql stable security definer set search_path = ''
as $$ select code from public.profiles where id = auth.uid() $$;

-- ---------- Registro: siempre estudiante, solo @uni.pe ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_school uuid;
begin
  if lower(coalesce(new.email, '')) not like '%@uni.pe' then
    raise exception 'Solo se permiten correos institucionales @uni.pe';
  end if;

  select id into v_school
  from public.schools
  where code = upper(nullif(trim(new.raw_user_meta_data ->> 'school_code'), ''));

  -- El rol NUNCA se toma de los metadatos: siempre 'student'.
  insert into public.profiles (id, email, full_name, code, school_id, role)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(upper(trim(new.raw_user_meta_data ->> 'code')), ''),
    v_school,
    'student'
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Protección de columnas sensibles ----------
-- El usuario solo puede editar su nombre. Rol, escuela, departamento y
-- estado solo los cambia el admin (vía set_user_role / set_user_scope).
revoke update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------- RLS ----------
alter table public.schools     enable row level security;
alter table public.departments enable row level security;
alter table public.profiles    enable row level security;

create policy schools_read on public.schools for select to anon, authenticated using (true);
create policy schools_admin on public.schools for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy departments_read on public.departments for select to authenticated using (true);
create policy departments_admin on public.departments for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Cada uno ve su perfil; el personal (docentes, jefes, admin) ve todos.
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_staff()));
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy profiles_admin on public.profiles for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
