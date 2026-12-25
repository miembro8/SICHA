-- SICHA · Registro de docentes y nombre real en toda la web (Helfer, 25 dic)
-- 1. Tabla docentes: un registro por docente, con la cuenta que tiene vinculada (si tiene).
--    sections.teacher_name y section_slots.teacher_name apuntan a ella: corregir un nombre lo corrige en todo.
-- 2. Vincular una cuenta ya no tapa el nombre: se muestra siempre el del docente, no el de la cuenta.

create table if not exists public.docentes (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null unique check (full_name = trim(full_name) and full_name <> ''),
  profile_id uuid references public.profiles (id) on delete set null,   -- cuenta con la que entra a SICHA; null: sin cuenta
  created_at timestamptz not null default now()
);
comment on table public.docentes is 'Registro de docentes. El nombre es el del horario; profile_id, su cuenta en SICHA';
create index if not exists docentes_profile_idx on public.docentes (profile_id);

alter table public.docentes enable row level security;
revoke all on public.docentes from anon, authenticated;
grant select on public.docentes to authenticated;
create policy docentes_read on public.docentes for select to authenticated using (true);

insert into public.docentes (full_name, profile_id)
select x.name, (array_agg(x.pid) filter (where x.pid is not null))[1]
from (select teacher_name as name, teacher_id as pid from public.sections
      union all
      select teacher_name, teacher_id from public.section_slots) x
where x.name is not null
group by x.name
on conflict (full_name) do nothing;

-- Un nombre nuevo en un horario entra solo al registro
create or replace function public.register_docente()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.teacher_name := nullif(trim(new.teacher_name), '');
  if new.teacher_name is not null then
    insert into public.docentes (full_name, profile_id) values (new.teacher_name, new.teacher_id)
    on conflict (full_name) do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.register_docente() from public, anon, authenticated;
create or replace trigger sections_register_docente
  before insert or update of teacher_name on public.sections
  for each row execute function public.register_docente();
create or replace trigger section_slots_register_docente
  before insert or update of teacher_name on public.section_slots
  for each row execute function public.register_docente();

alter table public.sections add constraint sections_docente_fkey
  foreign key (teacher_name) references public.docentes (full_name) on update cascade;
alter table public.section_slots add constraint section_slots_docente_fkey
  foreign key (teacher_name) references public.docentes (full_name) on update cascade;
create index if not exists sections_teacher_name_idx on public.sections (teacher_name);
create index if not exists section_slots_teacher_name_idx on public.section_slots (teacher_name);

create or replace function public.link_teacher_name(p_teacher_name text, p_teacher_id uuid)
returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  update public.docentes set profile_id = p_teacher_id
   where upper(full_name) = upper(trim(p_teacher_name));
  update public.sections set teacher_id = p_teacher_id
   where upper(trim(teacher_name)) = upper(trim(p_teacher_name));
  get diagnostics n = row_count;
  update public.section_slots set teacher_id = p_teacher_id
   where upper(trim(teacher_name)) = upper(trim(p_teacher_name));
  return n;
end $$;

-- ---------- El nombre del docente va primero; el de la cuenta, solo si falta ----------
create or replace view public.v_schedule with (security_invoker = true) as
select
  s.period_id, ap.code as period_code, ap.type as period_type,
  s.id as section_id, s.code as section_code,
  c.id as course_id, c.code as course_code, c.name as course_name, c.credits,
  coalesce(sl.teacher_id, s.teacher_id) as teacher_id,
  coalesce(sl.teacher_name, s.teacher_name, sp.full_name, p.full_name) as teacher_name,
  sl.id as slot_id, sl.day_of_week, sl.start_time, sl.end_time, sl.category,
  cr.id as classroom_id, cr.name as classroom_name
from public.sections s
join public.academic_periods ap on ap.id = s.period_id
join public.courses c on c.id = s.course_id
left join public.profiles p on p.id = s.teacher_id
left join public.section_slots sl on sl.section_id = s.id
left join public.profiles sp on sp.id = sl.teacher_id
left join public.classrooms cr on cr.id = sl.classroom_id;

-- El mismo cambio en las funciones que muestran al docente; el resto de cada una queda igual
do $$
declare
  f text;
  v_old text;
  v_new text;
begin
  foreach f in array array['summer_round2_options', 'my_summer_plan', 'summer_other_slots', 'set_period_state', 'slot_conflicts'] loop
    v_old := pg_get_functiondef(('public.' || f)::regproc);
    v_new := replace(replace(v_old,
      'coalesce(pr.full_name, s.teacher_name',                  'coalesce(s.teacher_name, pr.full_name'),
      'coalesce(pr.full_name, sl.teacher_name, s.teacher_name)', 'coalesce(sl.teacher_name, s.teacher_name, pr.full_name)');
    if v_new = v_old then raise exception 'No se encontró el nombre del docente en %', f; end if;
    execute v_new;
  end loop;
end $$;

create or replace function public.period_pending_teachers(p_period_id uuid)
returns table(teacher_id uuid, teacher_name text, sections int, has_draft boolean)
language sql stable security definer set search_path = '' as $$
  select s.teacher_id, string_agg(distinct s.teacher_name, ', '), count(*)::int,
         exists (select 1 from public.schedule_proposals sp
                  where sp.period_id = p_period_id and sp.teacher_id = s.teacher_id)
    from public.sections s
   where public.my_role() = 'admin' and s.period_id = p_period_id and s.teacher_id is not null
     and not public.section_is_final(s.id)
   group by s.teacher_id
   order by 2
$$;

-- ---------- Verano: docente sugerido y apertura del curso, con el registro ----------
-- Quién dictó cada curso en su último ciclo regular: primero los de teoría, luego los de solo práctica
create or replace function public.summer_teacher_history()
returns table (course_id uuid, period_code text, section_code text, teacher_id uuid, teacher_name text)
language sql stable security definer set search_path = ''
as $$
  with h as (
    select distinct on (v.course_id, v.period_code, v.teacher_name)
           v.course_id, v.period_code, v.section_code, v.teacher_name, coalesce(v.category::text = 'Teoria', false) as theory
    from public.v_schedule v
    where public.is_admin() and v.period_type = 'regular' and v.teacher_name is not null
    order by v.course_id, v.period_code, v.teacher_name, theory desc, v.section_code
  )
  select h.course_id, h.period_code, h.section_code, d.profile_id, h.teacher_name
  from h
  left join public.docentes d on d.full_name = h.teacher_name
  where h.period_code = (select max(x.period_code) from h x where x.course_id = h.course_id)
  order by h.course_id, h.theory desc, h.section_code, h.teacher_name
$$;

create or replace function public.open_summer_course(
  p_period_id uuid, p_course_id uuid, p_teachers jsonb,   -- uno por sección: {"teacher_name": …}, o {"teacher_id": …} si la cuenta aún no figura en docentes
  p_min int default null, p_capacity int default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_period public.academic_periods;
  v_cap    int;
  v_n      int;
  v_item   jsonb;
  v_i      int := 0;
  v_id     uuid;
  v_name   text;
  v_prev   uuid;
  v_new    uuid[] := '{}';
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if p_teachers is null or jsonb_typeof(p_teachers) <> 'array' then raise exception 'Elige el docente de cada sección'; end if;
  v_n := jsonb_array_length(p_teachers);
  if v_n < 1 or v_n > 10 then raise exception 'Número de secciones no válido'; end if;

  v_cap := coalesce(p_capacity,
                    (select section_capacity from public.summer_course_settings
                      where period_id = p_period_id and course_id = p_course_id),
                    v_period.default_section_capacity);

  insert into public.summer_course_settings (period_id, course_id, min_interested, section_capacity,
                                             status, sections_opened, updated_by)
  values (p_period_id, p_course_id, p_min, v_cap, 'confirmado', v_n, auth.uid())
  on conflict (period_id, course_id) do update
    set min_interested = coalesce(excluded.min_interested, public.summer_course_settings.min_interested),
        section_capacity = excluded.section_capacity,
        status = 'confirmado', sections_opened = excluded.sections_opened,
        updated_by = auth.uid(), updated_at = now();

  for v_item in select * from jsonb_array_elements(p_teachers) loop
    v_i := v_i + 1;
    v_id := nullif(v_item ->> 'teacher_id', '')::uuid;
    v_name := nullif(trim(v_item ->> 'teacher_name'), '');

    if v_name is not null then
      select d.full_name, d.profile_id into v_name, v_id from public.docentes d where upper(d.full_name) = upper(v_name);
      if not found then raise exception 'No se encontró al docente de la sección %', chr(64 + v_i); end if;
    elsif v_id is not null then
      select coalesce((select d.full_name from public.docentes d where d.profile_id = v_id order by d.full_name limit 1), pr.full_name)
        into v_name from public.profiles pr where pr.id = v_id;
    end if;
    if v_name is null then raise exception 'Elige el docente de la sección %', chr(64 + v_i); end if;
    if v_id is not null and not exists (select 1 from public.profiles where id = v_id and is_active and role = 'teacher') then
      raise exception 'La cuenta elegida para la sección % no es de un docente activo', chr(64 + v_i);
    end if;

    select teacher_id into v_prev from public.sections
     where period_id = p_period_id and course_id = p_course_id and code = chr(64 + v_i) and is_open;
    if v_id is not null and v_id is distinct from v_prev then v_new := v_new || v_id; end if;

    insert into public.sections (period_id, course_id, code, teacher_id, teacher_name, capacity, is_open)
    values (p_period_id, p_course_id, chr(64 + v_i), v_id, v_name, v_cap, true)
    on conflict (period_id, course_id, code) do update
      set teacher_id = excluded.teacher_id, teacher_name = excluded.teacher_name,
          capacity = excluded.capacity, is_open = true;
  end loop;

  update public.sections set is_open = false
   where period_id = p_period_id and course_id = p_course_id and ascii(code) > 64 + v_n;

  -- Un docente que ya no dicta la sección deja de tenerla en su borrador
  delete from public.proposal_slots ps
   using public.schedule_proposals p, public.sections s
   where p.id = ps.proposal_id and s.id = ps.section_id and p.status = 'borrador'
     and s.period_id = p_period_id and s.course_id = p_course_id
     and (not s.is_open or s.teacher_id is distinct from p.teacher_id);

  perform public.notify(v_new, 'sistema', 'Te asignaron un curso de verano',
    (select public.pretty_course_name(name) from public.courses where id = p_course_id)
      || ': arma su horario en «Mi propuesta».', '/docente/horario');
end $$;
