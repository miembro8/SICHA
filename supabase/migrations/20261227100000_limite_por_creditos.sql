-- =====================================================================
-- SICHA · Verano: el límite por alumno es de 11 créditos en total, no de 2 cursos
-- =====================================================================
-- Vale en el sondeo 1, el sondeo 2 y el plazo de cambio. En el plazo de cambio se mantiene,
-- además, que solo se reemplazan los cursos que no se abrieron.
-- Ningún par de cursos pasa de 10 créditos: lo que permitía el límite anterior sigue siendo válido.

alter table public.academic_periods
  add column max_credits_per_student smallint not null default 11 check (max_credits_per_student > 0);

comment on column public.academic_periods.max_credits_per_student is 'Verano: máximo de créditos por alumno, sumando sus cursos';
comment on column public.academic_periods.max_courses_per_student is 'Sin uso desde el 27 dic 2026: reemplazada por max_credits_per_student';

-- La posición de cada curso ya no se limita a 1 o 2
alter table public.summer_selections drop constraint summer_selections_priority_check;
alter table public.summer_selections add constraint summer_selections_priority_check check (priority >= 1);

CREATE OR REPLACE FUNCTION public.submit_summer_survey(p_period_id uuid, p_declared_recent_credits integer, p_courses jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid     uuid := auth.uid();
  v_period  public.academic_periods;
  v_survey  uuid;
  v_course  jsonb;
  v_sel     uuid;
  v_ids     uuid[];
  v_missing text;
  v_credits int;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión'; end if;
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes participan del sondeo'; end if;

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
      and not exists (select 1 from public.summer_course_settings scs
                      where scs.period_id = p_period_id and scs.course_id = s.course_id and scs.status = 'descartado')
      and not exists (select 1 from public.my_eligible_courses(p_period_id) e where e.course_id = s.course_id);
    if v_missing is not null then
      raise exception 'Con esos créditos ya no puedes llevar: %. Quítalo de tu selección y vuelve a guardar los créditos.', v_missing;
    end if;
    return v_survey;
  end if;

  if jsonb_typeof(p_courses) <> 'array' then raise exception 'Lista de cursos no válida'; end if;

  select array_agg((c ->> 'course_id')::uuid) into v_ids from jsonb_array_elements(p_courses) c;
  select coalesce(sum(credits), 0) into v_credits from public.courses where id = any (v_ids);
  if v_credits > v_period.max_credits_per_student then
    raise exception 'Tus cursos suman % créditos y en verano puedes llevar como máximo %', v_credits, v_period.max_credits_per_student;
  end if;

  insert into public.summer_surveys (period_id, student_id, declared_recent_credits)
  values (p_period_id, v_uid, coalesce(p_declared_recent_credits, 0))
  on conflict (period_id, student_id) do update
    set declared_recent_credits = excluded.declared_recent_credits, updated_at = now()
  returning id into v_survey;

  -- Validar cada curso contra el plan y el ciclo relativo (ya con los créditos declarados)
  for v_course in select * from jsonb_array_elements(p_courses) loop
    if exists (select 1 from public.summer_course_settings scs
               where scs.period_id = p_period_id and scs.course_id = (v_course ->> 'course_id')::uuid
                 and scs.status = 'descartado') then
      raise exception '% no se abre este verano. Elige otro curso.',
        (select public.pretty_course_name(name) from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;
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
end $function$;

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
  v_credits int;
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
  select coalesce(sum(credits), 0) into v_credits from public.courses where id = any (v_ids);
  if v_credits > v_period.max_credits_per_student then
    raise exception 'Tus cursos suman % créditos y en verano puedes llevar como máximo %', v_credits, v_period.max_credits_per_student;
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
            (select min(g) from generate_series(1, 50) g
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
