-- =====================================================================
-- SICHA · Quitar «departments» (Helfer, 23 dic)
-- Ya no hay jefe de departamento: la tabla y las columnas department_id
-- quedaron de la antigua cadena jefe → director → decano y no se usan.
-- Antes: departments (1 fila «Departamento General»), profiles.department_id,
-- courses.department_id, schedule_proposals.department_id, my_department_id().
-- =====================================================================

-- 1) Vistas que exponían courses.department_id (se recrean sin esa columna)
drop view if exists public.v_mis_secciones;
drop view if exists public.v_mis_cursos;
drop view if exists public.v_plan_courses;

create view public.v_plan_courses
with (security_invoker = true) as
  select sp.school_id,
         s.code as school_code,
         sp.id as plan_id,
         c.id as course_id,
         c.code as course_code,
         c.name as course_name,
         coalesce(pc.credits_override, c.credits) as credits,
         pc.cycle,
         pc.course_type,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name) order by p.code)
                     from public.plan_prerequisites pp
                     join public.courses p on p.id = pp.prerequisite_id
                    where pp.plan_id = pc.plan_id and pp.course_id = pc.course_id), '[]'::jsonb) as prerequisites
  from public.plan_courses pc
  join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
  join public.schools s on s.id = sp.school_id
  join public.courses c on c.id = pc.course_id and c.is_active;

create view public.v_mis_cursos
with (security_invoker = true) as
  select v.course_id, v.course_code, v.course_name, v.credits,
         v.cycle, v.course_type, v.prerequisites,
         ctx.school_id, ctx.school_code, ctx.relative_cycle as mi_ciclo
  from public.my_academic_context(
         (select id from public.academic_periods where is_active limit 1)) ctx
  join public.v_plan_courses v on v.school_id = ctx.school_id
  where v.course_type = 'obligatorio' or ctx.relative_cycle >= 6;

create view public.v_mis_secciones
with (security_invoker = true) as
  select s.*, mc.course_type, mc.cycle as cycle_en_mi_plan
  from public.v_published_sections s
  join public.v_mis_cursos mc on mc.course_id = s.course_id
  where s.school_id = mc.school_id;

grant select on public.v_plan_courses, public.v_mis_cursos, public.v_mis_secciones
  to anon, authenticated;

-- 2) La propuesta del docente solo hereda su escuela
create or replace function public.fill_proposal_scope()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select coalesce(new.school_id, school_id)
    into new.school_id
  from public.profiles where id = new.teacher_id;
  return new;
end $$;

-- 3) Asignar rol: sin departamento
drop function if exists public.set_user_role(uuid, public.user_role, uuid, uuid);
create function public.set_user_role(p_user_id uuid, p_role public.user_role, p_school_id uuid default null)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare v public.profiles;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede asignar roles'; end if;
  if p_user_id = auth.uid() and p_role <> 'admin' then
    raise exception 'No puedes quitarte tu propio rol de administrador';
  end if;
  if p_role not in ('student', 'teacher', 'admin') then
    raise exception 'Solo hay tres roles: estudiante, docente o administrador';
  end if;

  update public.profiles
     set role = p_role,
         school_id = coalesce(p_school_id, school_id)
   where id = p_user_id
  returning * into v;
  if not found then raise exception 'Usuario no encontrado'; end if;

  perform public.notify(array[p_user_id], 'sistema', 'Tu rol cambió',
                        'Ahora tienes el rol: ' || p_role::text, '/');
  return v;
end $$;
revoke execute on function public.set_user_role(uuid, public.user_role, uuid) from public, anon;
grant execute on function public.set_user_role(uuid, public.user_role, uuid) to authenticated;

-- 4) Columnas, función y tabla
drop function if exists public.my_department_id();
alter table public.profiles           drop column if exists department_id;
alter table public.courses            drop column if exists department_id;
alter table public.schedule_proposals drop column if exists department_id;
drop table if exists public.departments;
