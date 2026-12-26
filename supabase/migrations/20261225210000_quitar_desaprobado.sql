-- Quita «¿Has desaprobado este curso?» de la base (aprobado por Helfer el 25 dic 2026).
-- La web dejó de usarlo con el PR 18. Las dos funciones quedan igual, sin esos campos.

set local lock_timeout = '5s';

-- Si alguna respuesta tuviera datos de verdad, no se borra nada
do $$
begin
  if exists (select 1 from public.summer_selections where has_failed or failed_count <> 0) then
    raise exception 'Hay respuestas con cursos desaprobados: revisar antes de continuar';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.submit_summer_round2(p_period_id uuid, p_courses jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_period public.academic_periods;
  v_survey uuid;
  v_ids    uuid[];
  v_item   jsonb;
  v_course uuid;
  v_name   text;
  v_sel    uuid;
  v_missing text;
  v_change  int := 0;          -- cursos que puede reemplazar (plazo de cambio)
  v_round   smallint := 2;
  v_kept    uuid[];
begin
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes participan del sondeo'; end if;
  if not public.summer_round2_is_open(p_period_id) then
    v_change := public.summer_change_slots(p_period_id);
    if v_change = 0 then raise exception 'El sondeo 2 está cerrado'; end if;
    v_round := 3;
  end if;
  select * into v_period from public.academic_periods where id = p_period_id;

  if p_courses is null or jsonb_typeof(p_courses) <> 'array' then raise exception 'Lista de cursos no válida'; end if;
  select coalesce(array_agg(distinct (c ->> 'course_id')::uuid), '{}') into v_ids from jsonb_array_elements(p_courses) c;
  if cardinality(v_ids) <> jsonb_array_length(p_courses) then raise exception 'Hay un curso repetido'; end if;
  if cardinality(v_ids) > v_period.max_courses_per_student then
    raise exception 'Puedes elegir como máximo % cursos', v_period.max_courses_per_student;
  end if;

  insert into public.summer_surveys (period_id, student_id) values (p_period_id, auth.uid())
  on conflict (period_id, student_id) do update set updated_at = now()
  returning id into v_survey;

  if v_round = 3 then
    select coalesce(array_agg(se.course_id), '{}') into v_kept
    from public.summer_selections se
    join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id
         and scs.status = 'confirmado'
    where se.survey_id = v_survey and se.withdrawn_at is null and se.round < 3 and se.readded_at is null;
    if not (v_kept <@ v_ids) then
      raise exception 'En este plazo solo puedes reemplazar el curso que no se abrió; los demás se mantienen';
    end if;
    if cardinality(v_ids) - cardinality(v_kept) > v_change then
      raise exception 'Puedes agregar solo % curso(s), en lugar de los que no se abrieron', v_change;
    end if;
  end if;

  for v_item in select * from jsonb_array_elements(p_courses) loop
    v_course := (v_item ->> 'course_id')::uuid;
    select public.pretty_course_name(name) into v_name from public.courses where id = v_course;

    if coalesce(v_item ->> 'commitment', '') not in ('seguro', 'opcional') then
      raise exception 'Marca si llevarás % sí o sí o si es opcional', coalesce(v_name, 'cada curso');
    end if;

    if v_round = 2 then
      -- Puede elegir también un curso que todavía no se abre; solo no los que el admin descartó
      if exists (select 1 from public.summer_course_settings scs
                 where scs.period_id = p_period_id and scs.course_id = v_course and scs.status = 'descartado') then
        raise exception '% no se abre este verano', coalesce(v_name, 'El curso');
      end if;
    elsif not exists (select 1 from public.summer_course_settings scs
                   join public.sections s on s.period_id = scs.period_id and s.course_id = scs.course_id and s.is_open
                   where scs.period_id = p_period_id and scs.course_id = v_course and scs.status = 'confirmado') then
      raise exception '% no está entre los cursos abiertos', coalesce(v_name, 'El curso');
    end if;

    select id into v_sel from public.summer_selections
     where survey_id = v_survey and course_id = v_course;   -- null si es nuevo para el alumno

    if not exists (select 1 from public.my_eligible_courses(p_period_id) e where e.course_id = v_course)
       and not exists (select 1 from public.summer_selections where id = v_sel and withdrawn_at is null) then
      raise exception '% no está disponible para tu ciclo o plan', v_name;
    end if;

    -- Prerrequisitos: declarados ahora, o ya declarados cuando eligió el curso
    select string_agg(public.pretty_course_name(p.name), ', ') into v_missing
    from public.v_plan_courses v
    cross join lateral jsonb_array_elements(v.prerequisites) pr
    join public.courses p on p.id = (pr ->> 'id')::uuid
    where v.course_id = v_course
      and v.school_id = (select school_id from public.my_academic_context(p_period_id))
      and not exists (select 1 from jsonb_array_elements(coalesce(v_item -> 'prerequisites', '[]')) d
                      where (d ->> 'prerequisite_id')::uuid = p.id and (d ->> 'declared_approved')::boolean)
      and not exists (select 1 from public.summer_selection_prereqs q
                      where q.selection_id = v_sel and q.prerequisite_id = p.id and q.declared_approved);
    if v_missing is not null then
      raise exception 'Para llevar % debes haber aprobado: %', v_name, v_missing;
    end if;

    if exists (select 1 from public.v_plan_courses v
               cross join lateral jsonb_array_elements(v.prerequisites) pr
               where v.course_id = v_course
                 and v.school_id = (select school_id from public.my_academic_context(p_period_id))
                 and (pr ->> 'id')::uuid = any (v_ids)) then
      raise exception 'No puedes llevar % junto con su prerrequisito', v_name;
    end if;
  end loop;

  -- Lo agregado desde el sondeo 2 que ya no quiere, se borra; lo del sondeo 1 queda como retirado.
  -- Su respuesta es completa: cuenta solo en los cursos que envía, se abran ya o todavía no.
  delete from public.summer_selections
   where survey_id = v_survey and round >= v_round and not (course_id = any (v_ids));
  if v_round = 2 then
    update public.summer_selections se
       set withdrawn_at = case when se.course_id = any (v_ids) then null else now() end, readded_at = null
     where se.survey_id = v_survey and se.round = 1
       and (se.withdrawn_at is null) is distinct from (se.course_id = any (v_ids));
  else
    update public.summer_selections
       set withdrawn_at = now(), readded_at = null
     where survey_id = v_survey and readded_at is not null and withdrawn_at is null
       and not (course_id = any (v_ids));
  end if;

  for v_item in select * from jsonb_array_elements(p_courses) loop
    v_course := (v_item ->> 'course_id')::uuid;
    update public.summer_selections set commitment = v_item ->> 'commitment'
     where survey_id = v_survey and course_id = v_course
       and commitment is distinct from v_item ->> 'commitment';
    if exists (select 1 from public.summer_selections
               where survey_id = v_survey and course_id = v_course and withdrawn_at is null) then
      continue;
    end if;
    -- Plazo de cambio: retoma un curso que había dejado en el sondeo 2
    update public.summer_selections set withdrawn_at = null, readded_at = now()
     where survey_id = v_survey and course_id = v_course;
    if found then continue; end if;
    insert into public.summer_selections (survey_id, course_id, round, commitment, priority)
    values (v_survey, v_course, v_round, v_item ->> 'commitment',
            (select min(g) from generate_series(1, 2) g
              where not exists (select 1 from public.summer_selections x
                                where x.survey_id = v_survey and x.round = v_round and x.priority = g)))
    returning id into v_sel;
    insert into public.summer_selection_prereqs (selection_id, prerequisite_id, declared_approved)
    select v_sel, (d ->> 'prerequisite_id')::uuid, (d ->> 'declared_approved')::boolean
    from jsonb_array_elements(coalesce(v_item -> 'prerequisites', '[]')) d;
  end loop;

  -- En el plazo de cambio se guarda aparte: así se sabe quién decidió no llevar otro y quién no respondió
  update public.summer_surveys
     set final_confirmed_at  = case when v_round = 2 then now() else final_confirmed_at end,
         change_confirmed_at = case when v_round = 3 then now() else change_confirmed_at end,
         updated_at = now()
   where id = v_survey;
  return cardinality(v_ids);
end $function$;

drop function public.summer_round2_options(uuid);
CREATE FUNCTION public.summer_round2_options(p_period_id uuid)
 RETURNS TABLE(course_id uuid, course_code text, course_name text, credits integer, cycle smallint, course_type text, prerequisites jsonb, interested integer, min_interested integer, selected boolean, locked boolean, declared_prereqs uuid[], sections jsonb, course_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with per as (
    select * from public.academic_periods
    where id = p_period_id and type = 'verano' and state::text in ('confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados')
  ),
  mine as (
    select se.*
    from public.summer_selections se
    join public.summer_surveys sv on sv.id = se.survey_id
    where sv.period_id = p_period_id and sv.student_id = auth.uid()
  ),
  latest as (
    select distinct on (p.teacher_id) p.*
    from public.schedule_proposals p
    where p.period_id = p_period_id and p.status <> 'rechazada'
      and (p.status <> 'borrador' or p.shared_at is not null)
    order by p.teacher_id, p.version desc
  ),
  secs as (
    select s.course_id,
           jsonb_agg(jsonb_build_object(
             'section_code', s.code,
             'teacher_name', coalesce(s.teacher_name, pr.full_name),
             'schedule_status', public.summer_section_status(s.id),
             'slots', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'day_of_week', ps.day_of_week, 'start_time', ps.start_time, 'end_time', ps.end_time,
                        'category', ps.category, 'classroom_name', cr.name) order by ps.day_of_week, ps.start_time)
               from latest l
               join public.proposal_slots ps on ps.proposal_id = l.id and ps.section_id = s.id and l.teacher_id = s.teacher_id
               left join public.classrooms cr on cr.id = ps.classroom_id), '[]'::jsonb)
           ) order by s.code) as sections
    from public.sections s
    left join public.profiles pr on pr.id = s.teacher_id
    where s.period_id = p_period_id and s.is_open
    group by s.course_id
  )
  select c.id, c.code, c.name, c.credits::int, v.cycle, v.course_type::text, coalesce(v.prerequisites, '[]'::jsonb),
         coalesce(d.interested, 0), coalesce(scs.min_interested, per.default_min_interested)::int,
         m.id is not null and m.withdrawn_at is null,
         -- en el plazo de cambio, los cursos que ya tenía y sí abren quedan fijos
         per.state::text = 'cursos_confirmados' and m.id is not null and m.withdrawn_at is null
           and m.round < 3 and m.readded_at is null,
         coalesce((select array_agg(q.prerequisite_id) from public.summer_selection_prereqs q
                   where q.selection_id = m.id and q.declared_approved), '{}'),
         case when st.status = 'confirmado' then secs.sections else '[]'::jsonb end,
         st.status
  from per
  cross join public.courses c
  left join public.summer_course_settings scs on scs.period_id = per.id and scs.course_id = c.id
  left join secs on secs.course_id = c.id
  cross join lateral (
    -- 'confirmado' solo si ya tiene docente propuesto; sin decisión del admin, todavía no se abre
    select case when scs.status = 'confirmado' and secs.course_id is null then 'en_sondeo'
                else coalesce(scs.status::text, 'en_sondeo') end as status
  ) st
  left join public.v_plan_courses v on v.course_id = c.id
       and v.school_id = (select school_id from public.my_academic_context(p_period_id))
  left join mine m on m.course_id = c.id
  left join public.summer_demand_counts d on d.period_id = per.id and d.course_id = c.id
  where (c.id in (select e.course_id from public.my_eligible_courses(p_period_id) e)
         or (m.id is not null and m.withdrawn_at is null))
    -- en el plazo de cambio ya se sabe qué se abre: solo esos
    and st.status <> 'descartado'
    and (st.status = 'confirmado' or per.state::text <> 'cursos_confirmados')
  order by case st.status when 'confirmado' then 0 when 'descartado' then 2 else 1 end, v.cycle nulls last, c.code
$function$;
revoke all on function public.summer_round2_options(uuid) from public, anon;
grant execute on function public.summer_round2_options(uuid) to authenticated, service_role;

alter table public.summer_selections drop column has_failed, drop column failed_count;
