-- SICHA · Verano sin letras de sección (Helfer, 25 dic)
-- Las secciones (A, B…) las designa la facultad y salen con el horario oficial. En verano SICHA solo
-- propone 1 o 2 docentes por curso: un grupo, dos grupos del mismo docente o dos docentes con uno cada uno.
-- sections.code sigue por dentro (A = grupo 1, B = grupo 2), pero en verano no se muestra. El regular no cambia.

create or replace function public.course_label(p_section_id uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select public.pretty_course_name(c.name) || case when ap.type = 'verano' then '' else ' · Sección ' || s.code end
    from public.sections s
    join public.courses c on c.id = s.course_id
    join public.academic_periods ap on ap.id = s.period_id
   where s.id = p_section_id
$$;

create or replace view public.v_schedule with (security_invoker = true) as
select
  s.period_id, ap.code as period_code, ap.type as period_type,
  s.id as section_id, case when ap.type = 'verano' then null else s.code end as section_code,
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

-- Mensajes de error sin letra; el resto de cada función queda igual
do $$
declare
  r     record;
  v_old text;
  v_new text;
begin
  for r in select * from (values
    ('share_summer_proposal',
     $q$string_agg(public.pretty_course_name(c.name) || ' (sección ' || s.code || ')', ', ')$q$,
     $q$string_agg(distinct public.pretty_course_name(c.name), ', ')$q$),
    ('set_period_state',
     $q$string_agg(format('%s · Sección %s (%s)', public.pretty_course_name(c.name), s.code,
                             coalesce(s.teacher_name, pr.full_name, 'sin docente')), ', ' order by c.name, s.code)$q$,
     $q$string_agg(distinct format('%s (%s)', public.pretty_course_name(c.name),
                             coalesce(s.teacher_name, pr.full_name, 'sin docente')), ', ')$q$),
    ('open_summer_course', $q$'Elige el docente de cada sección'$q$, $q$'Elige el docente de cada grupo'$q$),
    ('open_summer_course',
     $q$if v_n < 1 or v_n > 10 then raise exception 'Número de secciones no válido'$q$,
     $q$if v_n < 1 or v_n > 2 then raise exception 'Se proponen 1 o 2 docentes por curso'$q$),
    ('open_summer_course', $q$'No se encontró al docente de la sección %', chr(64 + v_i)$q$, $q$'No se encontró al docente del grupo %', v_i$q$),
    ('open_summer_course', $q$'Elige el docente de la sección %', chr(64 + v_i)$q$, $q$'Elige el docente del grupo %', v_i$q$),
    ('open_summer_course',
     $q$'La cuenta elegida para la sección % no es de un docente activo', chr(64 + v_i)$q$,
     $q$'La cuenta elegida para el grupo % no es de un docente activo', v_i$q$)
  ) t(f, a, b) loop
    v_old := pg_get_functiondef(('public.' || r.f)::regproc);
    v_new := replace(v_old, r.a, r.b);
    if v_new = v_old then raise exception 'No se encontró el texto por cambiar en %: %', r.f, r.a; end if;
    execute v_new;
  end loop;
end $$;

-- Docentes del último ciclo regular: section_code es la sección donde dictó la teoría; null si solo llevó la práctica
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
  select h.course_id, h.period_code, case when h.theory then h.section_code end, d.profile_id, h.teacher_name
  from h
  left join public.docentes d on d.full_name = h.teacher_name
  where h.period_code = (select max(x.period_code) from h x where x.course_id = h.course_id)
  order by h.course_id, h.theory desc, h.section_code, h.teacher_name
$$;
