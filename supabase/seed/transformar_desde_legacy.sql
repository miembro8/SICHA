-- =====================================================================
-- SICHA · Copia ordenada de los datos de la base anterior
-- =====================================================================
-- Cómo se usa (una sola vez, en el proyecto nuevo):
--   1. Se crean en el esquema `legacy` las tablas de la base anterior con
--      sus mismas columnas y se cargan sus filas (lo hace Claude por el
--      conector; los datos personales NO se guardan en el repositorio).
--   2. Se ejecuta este script. Ordena y limpia los datos al pasarlos a `public`.
--   3. Se borra el esquema `legacy`.
--
-- Parámetro: periodo al que pertenecen los horarios de `reference_schedules`.
--   select set_config('sicha.periodo_historico', '2026-1', false);

begin;

-- ---------- Escuelas y departamentos (se conservan los ids) ----------
insert into public.schools (id, code, name, created_at)
select id, upper(trim(code)), name, coalesce(created_at, now()) from legacy.schools
on conflict (code) do nothing;

insert into public.departments (id, code, name, created_at)
select id, upper(trim(code)), name, coalesce(created_at, now()) from legacy.departments
on conflict (code) do nothing;

-- ---------- Catálogo de cursos ----------
-- Solo cursos que están en algún plan o aparecen en los horarios.
-- (Se descartan los cursos de prueba como MAT101, FIS101, PROG01...)
insert into public.courses (id, code, name, credits, department_id, is_active, created_at)
select c.id, upper(trim(c.code)), trim(c.name), c.credits, c.department_id, c.is_active, coalesce(c.created_at, now())
from legacy.courses c
where exists (select 1 from legacy.curriculum cu where cu.course_id = c.id)
   or exists (select 1 from legacy.reference_schedules r where upper(trim(r.course_code)) = upper(trim(c.code)))
on conflict (code) do nothing;

-- ---------- Planes de estudio: uno vigente por escuela ----------
insert into public.study_plans (school_id, code, name, is_current)
select s.id, s.code || '-VIGENTE', 'Plan de estudios ' || s.code, true
from public.schools s
on conflict (code) do nothing;

-- El ciclo sale de `curriculum` (no de courses.cycle, que tenía 96 diferencias)
insert into public.plan_courses (plan_id, course_id, cycle, course_type, credits_override)
select sp.id, cu.course_id, cu.cycle_in_plan, cu.course_type::text::public.plan_course_type,
       nullif(cu.credits_override, c.credits)
from legacy.curriculum cu
join public.study_plans sp on sp.school_id = cu.school_id and sp.is_current
join public.courses c on c.id = cu.course_id
on conflict do nothing;

insert into public.plan_prerequisites (plan_id, course_id, prerequisite_id)
select sp.id, cp.course_id, cp.prerequisite_id
from legacy.curriculum_prerequisites cp
join public.study_plans sp on sp.school_id = cp.school_id and sp.is_current
where exists (select 1 from public.plan_courses pc where pc.plan_id = sp.id and pc.course_id = cp.course_id)
  and exists (select 1 from public.courses where id = cp.prerequisite_id)
on conflict do nothing;

-- ---------- Rangos de ciclo relativo (999 pasa a 99 = egresado) ----------
insert into public.relative_cycle_ranges (school_id, cycle, min_credits, max_credits)
select s.id, case when rc.cycle_number >= 99 then 99 else rc.cycle_number end, rc.min_credits, least(rc.max_credits, 999)
from legacy.relative_cycles rc
join public.schools s on s.code = upper(trim(rc.school_code))
on conflict do nothing;

-- ---------- Periodos ----------
insert into public.academic_periods (id, code, type, name, state, starts_on, ends_on, is_active, created_at)
select id, code, type::text::public.period_type, name,
  case current_state::text
    when 'configuracion' then 'configuracion'
    when 'sondeo_abierto' then 'sondeo_abierto'
    when 'sondeo_cerrado' then 'sondeo_cerrado'
    when 'cursos_en_evaluacion' then 'cursos_en_evaluacion'
    when 'cursos_confirmados' then 'cursos_confirmados'
    when 'horarios_en_elaboracion' then 'horarios_en_elaboracion'
    else 'horario_publicado' end::public.period_state,
  start_date, end_date, is_active, coalesce(created_at, now())
from legacy.academic_periods
on conflict (code) do nothing;

-- Periodo de los horarios históricos (se crea si no existe)
insert into public.academic_periods (code, type, name, state)
select current_setting('sicha.periodo_historico'), 'regular',
       'Ciclo ' || current_setting('sicha.periodo_historico'), 'cerrado'
on conflict (code) do nothing;

-- ---------- Aulas (las que aparecen en los horarios) ----------
insert into public.classrooms (name, type)
select distinct trim(r.classroom_name),
       case when trim(r.classroom_name) ilike 'lab%' then 'Laboratorio' else 'Teoria' end::public.classroom_type
from legacy.reference_schedules r
where nullif(trim(r.classroom_name), '') is not null
on conflict (name) do nothing;

-- ---------- Horarios históricos -> secciones + bloques ----------
-- Una sección por (curso, código de sección). Docente de la sección = el que
-- dicta la teoría; si la práctica la dicta otro, queda en el bloque.
with r as (
  select upper(trim(course_code)) as course_code, upper(trim(class_code)) as class_code,
         trim(teacher_name) as teacher_name, slot_category::text as cat,
         day_of_week, start_time, end_time, trim(classroom_name) as classroom_name
  from legacy.reference_schedules
  where nullif(trim(course_code), '') is not null
), sec as (
  select distinct on (course_code, coalesce(class_code, 'A'))
         course_code, coalesce(class_code, 'A') as class_code, teacher_name
  from r
  order by course_code, coalesce(class_code, 'A'), (cat = 'Teoria') desc, teacher_name
)
insert into public.sections (period_id, course_id, code, teacher_name)
select ap.id, c.id, sec.class_code, sec.teacher_name
from sec
join public.courses c on c.code = sec.course_code
join public.academic_periods ap on ap.code = current_setting('sicha.periodo_historico')
on conflict (period_id, course_id, code) do nothing;

insert into public.section_slots (section_id, day_of_week, start_time, end_time, classroom_id, category, teacher_name)
select s.id,
       case lower(trim(r.day_of_week))
         when 'lunes' then 1 when 'martes' then 2 when 'miércoles' then 3 when 'miercoles' then 3
         when 'jueves' then 4 when 'viernes' then 5 when 'sábado' then 6 when 'sabado' then 6 else 7 end,
       r.start_time, r.end_time, cr.id, r.slot_category::text::public.slot_category,
       nullif(trim(r.teacher_name), s.teacher_name)
from legacy.reference_schedules r
join public.courses c on c.code = upper(trim(r.course_code))
join public.academic_periods ap on ap.code = current_setting('sicha.periodo_historico')
join public.sections s on s.period_id = ap.id and s.course_id = c.id
                      and s.code = coalesce(upper(trim(r.class_code)), 'A')
left join public.classrooms cr on cr.name = trim(r.classroom_name);

-- ---------- Datos de alumnos (Excel) ----------
-- orden_merito se descarta (ya no se usa).
insert into public.student_records (student_code, school_id, total_credits_approved,
                                    last_period_code, last_period_credits, source, updated_at)
select upper(trim(student_code)), school_id, total_credits_approved,
       last_period_code, last_period_credits, 'excel', coalesce(updated_at, now())
from legacy.student_credit_totals
where school_id is not null
on conflict (student_code) do update
  set total_credits_approved = excluded.total_credits_approved,
      last_period_code = excluded.last_period_code,
      last_period_credits = excluded.last_period_credits;

insert into public.gpa_ranges select code, label, min_gpa, max_gpa, max_credits from legacy.gpa_ranges
on conflict (code) do nothing;
insert into public.exam_types select code, label, sort_order from legacy.exam_types
on conflict (code) do nothing;

insert into public.debtors (id, student_code, concept, amount, currency, is_active, registered_at, cleared_at, notes)
select id, upper(trim(code)), concept, amount, currency, is_active, coalesce(registered_at, now()), cleared_at, notes
from legacy.debtors
on conflict (id) do nothing;

-- ---------- Perfiles: solo de usuarios que ya existan en auth.users del proyecto nuevo ----------
-- (si se copian las cuentas; si no, cada uno se vuelve a registrar y el admin reasigna roles)
insert into public.profiles (id, email, full_name, code, role, school_id, department_id, is_active)
select u.id, lower(p.email), p.full_name, nullif(upper(trim(p.code)), ''),
       p.role::text::public.user_role, p.school_id, p.department_id, p.is_active
from legacy.profiles p
join auth.users u on u.id = p.auth_id
where lower(p.email) like '%@uni.pe'
on conflict (id) do update
  set role = excluded.role, school_id = excluded.school_id,
      department_id = excluded.department_id, code = excluded.code, full_name = excluded.full_name;

-- ---------- Resumen ----------
select 'courses' t, count(*) from public.courses
union all select 'plan_courses', count(*) from public.plan_courses
union all select 'plan_prerequisites', count(*) from public.plan_prerequisites
union all select 'relative_cycle_ranges', count(*) from public.relative_cycle_ranges
union all select 'classrooms', count(*) from public.classrooms
union all select 'sections', count(*) from public.sections
union all select 'section_slots', count(*) from public.section_slots
union all select 'student_records', count(*) from public.student_records
union all select 'profiles', count(*) from public.profiles;

commit;
