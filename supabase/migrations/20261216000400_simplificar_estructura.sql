-- =====================================================================
-- SICHA · Simplificar consultas (Helfer, 16 dic)
--   1) Cada sección sabe de qué escuela es (sections.school_id).
--      Curso de una sola escuela → esa escuela (aunque la letra sea L).
--      Curso compartido → por letra: A–J Estadística (EPIES), K–Z Economía (EPIEC).
--      Un trigger la rellena al crear secciones (copia de referencia,
--      propuestas, verano) y no deja asignar una escuela cuyo plan no
--      tiene el curso.
--   2) Vistas por alumno: v_mis_cursos y v_mis_secciones.
--   3) Una sola escuela por alumno: profiles.school_id, sincronizada
--      desde student_records (Excel oficial de créditos).
-- Aditiva: no borra columnas ni datos.
-- =====================================================================

-- ---------- 1) Escuela de la sección ----------
alter table public.sections
  add column if not exists school_id uuid references public.schools(id);

create index if not exists sections_period_school_idx
  on public.sections (period_id, school_id);

create or replace function public.section_school_for(p_course_id uuid, p_code text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  with escuelas as (
    select distinct sp.school_id
    from public.plan_courses pc
    join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
    where pc.course_id = p_course_id
  )
  select case
    when (select count(*) from escuelas) = 1 then (select school_id from escuelas)
    when upper(coalesce(p_code, '')) < 'K'
      then (select id from public.schools where code = 'EPIES')
    else (select id from public.schools where code = 'EPIEC')
  end
$$;

create or replace function public.sections_set_school()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.school_id is null
     or (tg_op = 'UPDATE' and (new.course_id is distinct from old.course_id
                               or new.code is distinct from old.code)
         and new.school_id is not distinct from old.school_id) then
    new.school_id := public.section_school_for(new.course_id, new.code);
  end if;

  if new.school_id is not null and exists (
       select 1 from public.plan_courses pc
       join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
       where pc.course_id = new.course_id)
     and not exists (
       select 1 from public.plan_courses pc
       join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
       where pc.course_id = new.course_id and sp.school_id = new.school_id) then
    raise exception 'El curso de la sección % no pertenece al plan de esa escuela', new.code;
  end if;
  return new;
end $$;

drop trigger if exists sections_set_school on public.sections;
create trigger sections_set_school
  before insert or update of course_id, code, school_id on public.sections
  for each row execute function public.sections_set_school();

update public.sections s
   set school_id = public.section_school_for(s.course_id, s.code)
 where s.school_id is null;

-- La vista pública de secciones expone la escuela (columnas nuevas al final).
create or replace view public.v_published_sections
with (security_invoker = true) as
 select s.period_id,
    s.id as section_id,
    s.code as section_code,
    s.capacity,
    s.teacher_id,
    s.teacher_name,
    s.course_id,
    c.code as course_code,
    c.name as course_name,
    c.credits,
    (select min(pc.cycle)
       from public.plan_courses pc
       join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
      where pc.course_id = c.id
        and (public.my_school_id() is null or sp.school_id = public.my_school_id())) as cycle,
    coalesce((select jsonb_agg(jsonb_build_object(
                'id', ss.id, 'day_of_week', ss.day_of_week, 'start_time', ss.start_time,
                'end_time', ss.end_time, 'category', ss.category, 'classroom_id', ss.classroom_id,
                'classroom_name', cr.name, 'teacher_name', coalesce(ss.teacher_name, s.teacher_name))
                order by ss.day_of_week, ss.start_time)
              from public.section_slots ss
              left join public.classrooms cr on cr.id = ss.classroom_id
             where ss.section_id = s.id), '[]'::jsonb) as slots,
    s.school_id,
    sc.code as school_code
   from public.sections s
   join public.courses c on c.id = s.course_id
   left join public.schools sc on sc.id = s.school_id
  where s.is_open;

-- ---------- 3) Una sola escuela por alumno ----------
-- Excel oficial (student_records) → profiles.school_id.
create or replace function public.student_records_sync_school()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.school_id is not null then
    update public.profiles p
       set school_id = new.school_id
     where p.code = new.student_code
       and p.role = 'student'
       and p.school_id is distinct from new.school_id;
  end if;
  return new;
end $$;

drop trigger if exists student_records_sync_school on public.student_records;
create trigger student_records_sync_school
  after insert or update of school_id on public.student_records
  for each row execute function public.student_records_sync_school();

-- Al registrarse o cambiar su código, el alumno toma la escuela del Excel.
create or replace function public.profiles_school_from_record()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_school uuid;
begin
  if new.role = 'student' and new.code is not null then
    select sr.school_id into v_school
      from public.student_records sr where sr.student_code = new.code;
    if v_school is not null then
      new.school_id := v_school;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_school_from_record on public.profiles;
create trigger profiles_school_from_record
  before insert or update of code, school_id, role on public.profiles
  for each row execute function public.profiles_school_from_record();

update public.profiles p
   set school_id = sr.school_id
  from public.student_records sr
 where sr.student_code = p.code and p.role = 'student'
   and p.school_id is distinct from sr.school_id;

-- ---------- 2) Vistas por alumno ----------
-- Cursos del plan de MI escuela. Electivos solo desde 6.º ciclo relativo.
-- Uso: select * from v_mis_cursos where cycle = 3
create or replace view public.v_mis_cursos
with (security_invoker = true) as
  select v.course_id, v.course_code, v.course_name, v.credits,
         v.cycle, v.course_type, v.prerequisites,
         ctx.school_id, ctx.school_code, ctx.relative_cycle as mi_ciclo
  from public.my_academic_context(
         (select id from public.academic_periods where is_active limit 1)) ctx
  join public.v_plan_courses v on v.school_id = ctx.school_id
  where v.course_type = 'obligatorio' or ctx.relative_cycle >= 6;

-- Secciones abiertas de MI escuela, solo de cursos que puedo ver.
-- Uso: select * from v_mis_secciones where period_id = :id and cycle = 3
create or replace view public.v_mis_secciones
with (security_invoker = true) as
  select s.*, mc.course_type, mc.cycle as cycle_en_mi_plan
  from public.v_published_sections s
  join public.v_mis_cursos mc on mc.course_id = s.course_id
  where s.school_id = mc.school_id;

grant select on public.v_mis_cursos, public.v_mis_secciones to authenticated;

-- La RPC que ya usa la web pasa a filtrar por la escuela guardada.
create or replace function public.my_regular_sections(p_period_id uuid)
returns setof public.v_published_sections
language sql stable security invoker set search_path = ''
as $$
  with ctx as (select * from public.my_academic_context(p_period_id))
  select v.*
  from public.v_published_sections v
  cross join ctx
  join public.v_plan_courses pc on pc.school_id = ctx.school_id and pc.course_id = v.course_id
  where v.period_id = p_period_id
    and v.school_id = ctx.school_id
    and (pc.course_type = 'obligatorio' or ctx.relative_cycle >= 6)
  order by v.course_code, v.section_code
$$;
grant execute on function public.my_regular_sections(uuid) to authenticated;
