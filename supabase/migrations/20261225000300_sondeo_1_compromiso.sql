-- SICHA · Sondeo 1: «sí o sí» u «opcional» desde la primera elección (Helfer, 25 dic)
-- El sondeo 2 abre con esa elección ya marcada. Ya no se guarda si desaprobó el curso.
create or replace function public.submit_summer_survey(
  p_period_id uuid, p_declared_recent_credits int, p_courses jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_period  public.academic_periods;
  v_survey  uuid;
  v_course  jsonb;
  v_sel     uuid;
  v_ids     uuid[];
  v_missing text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión'; end if;
  if public.my_role() <> 'student' then raise exception 'Solo los estudiantes participan del sondeo'; end if;

  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if not public.survey_is_open(p_period_id) then raise exception 'El sondeo está cerrado'; end if;

  -- p_courses = null: solo guardar los créditos declarados, sin tocar los cursos
  if p_courses is null or jsonb_typeof(p_courses) = 'null' then
    insert into public.summer_surveys (period_id, student_id, declared_recent_credits)
    values (p_period_id, v_uid, coalesce(p_declared_recent_credits, 0))
    on conflict (period_id, student_id) do update
      set declared_recent_credits = excluded.declared_recent_credits, updated_at = now()
    returning id into v_survey;

    -- Al corregir los créditos (o si el admin deshabilitó adelantar), un curso ya guardado
    -- puede dejar de corresponderle: no se borra en silencio, el alumno decide cuál quitar.
    select string_agg(public.pretty_course_name(c.name), ', ' order by s.priority) into v_missing
    from public.summer_selections s
    join public.courses c on c.id = s.course_id
    where s.survey_id = v_survey
      and s.withdrawn_at is null
      and not exists (select 1 from public.my_eligible_courses(p_period_id) e where e.course_id = s.course_id);
    if v_missing is not null then
      raise exception 'Con esos créditos ya no puedes llevar: %. Quítalo de tu selección y vuelve a guardar los créditos.', v_missing;
    end if;
    return v_survey;
  end if;

  if jsonb_typeof(p_courses) <> 'array' or jsonb_array_length(p_courses) > v_period.max_courses_per_student then
    raise exception 'Puedes elegir como máximo % cursos', v_period.max_courses_per_student;
  end if;

  select array_agg((c ->> 'course_id')::uuid) into v_ids from jsonb_array_elements(p_courses) c;

  insert into public.summer_surveys (period_id, student_id, declared_recent_credits)
  values (p_period_id, v_uid, coalesce(p_declared_recent_credits, 0))
  on conflict (period_id, student_id) do update
    set declared_recent_credits = excluded.declared_recent_credits, updated_at = now()
  returning id into v_survey;

  -- Validar cada curso contra el plan y el ciclo relativo (ya con los créditos declarados)
  for v_course in select * from jsonb_array_elements(p_courses) loop
    if not exists (select 1 from public.my_eligible_courses(p_period_id) e
                   where e.course_id = (v_course ->> 'course_id')::uuid) then
      raise exception 'El curso % no está disponible para tu ciclo o plan',
        (select code from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;

    if coalesce(v_course ->> 'commitment', '') not in ('seguro', 'opcional') then
      raise exception 'Marca si llevarás % sí o sí o si es opcional',
        (select public.pretty_course_name(name) from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;

    -- Todos los prerrequisitos deben estar declarados como aprobados
    select string_agg(p.code, ', ') into v_missing
    from public.v_plan_courses v
    cross join lateral jsonb_array_elements(v.prerequisites) pr
    join public.courses p on p.id = (pr ->> 'id')::uuid
    where v.course_id = (v_course ->> 'course_id')::uuid
      and v.school_id = (select school_id from public.my_academic_context(p_period_id))
      and not exists (
        select 1 from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d
        where (d ->> 'prerequisite_id')::uuid = p.id and (d ->> 'declared_approved')::boolean);
    if v_missing is not null then
      raise exception 'Para llevar % debes haber aprobado: %',
        (select code from public.courses where id = (v_course ->> 'course_id')::uuid), v_missing;
    end if;

    -- No se puede llevar un curso junto con su propio prerrequisito
    if exists (select 1 from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d
               where (d ->> 'prerequisite_id')::uuid = any (v_ids)) then
      raise exception 'No puedes llevar % junto con su prerrequisito',
        (select code from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;
  end loop;

  -- Reemplazar la selección (los contadores de demanda se ajustan solos)
  delete from public.summer_selections where survey_id = v_survey and not (course_id = any (coalesce(v_ids, '{}')));
  -- (La restricción única de prioridad ahora es diferida: se puede reordenar
  --  sin el truco de prioridades negativas, que chocaba con el CHECK 1..2.)

  for v_course in select * from jsonb_array_elements(p_courses) loop
    insert into public.summer_selections (survey_id, course_id, priority, commitment)
    values (v_survey, (v_course ->> 'course_id')::uuid, (v_course ->> 'priority')::smallint,
            v_course ->> 'commitment')
    on conflict (survey_id, course_id) do update
      set priority = excluded.priority, commitment = excluded.commitment
    returning id into v_sel;

    delete from public.summer_selection_prereqs where selection_id = v_sel;
    insert into public.summer_selection_prereqs (selection_id, prerequisite_id, declared_approved)
    select v_sel, (d ->> 'prerequisite_id')::uuid, (d ->> 'declared_approved')::boolean
    from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d;
  end loop;

  return v_survey;
end $$;
