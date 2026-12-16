-- =====================================================================
-- SICHA · 10 · Correcciones halladas en la prueba del verano 2026-3 TEST
-- =====================================================================
-- 1) Cambiar la selección fallaba con summer_selections_priority_check:
--    submit_summer_survey ponía priority = -priority y el CHECK (1..2) lo
--    rechazaba. Ahora la unicidad de prioridad es diferida y no hace falta.
-- 2) Confirmar créditos (p_courses = []) borraba todos los cursos del alumno.
--    Ahora p_courses = null significa "solo créditos".
-- 3) El aviso "Curso con demanda mínima" se repetía cada vez que el conteo
--    bajaba y volvía a subir. Ahora se envía una sola vez por curso y periodo.
-- 4) Si el admin baja el mínimo y el curso ya lo cumple, ahora se avisa.

-- ---------- 1) Prioridad única, diferida ----------
alter table public.summer_selections drop constraint summer_selections_survey_id_priority_key;
alter table public.summer_selections add constraint summer_selections_survey_id_priority_key
  unique (survey_id, priority) deferrable initially deferred;

-- ---------- 1 y 2) Enviar sondeo ----------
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
    insert into public.summer_selections (survey_id, course_id, priority, has_failed, failed_count)
    values (v_survey, (v_course ->> 'course_id')::uuid, (v_course ->> 'priority')::smallint,
            coalesce((v_course ->> 'has_failed')::boolean, false),
            coalesce((v_course ->> 'failed_count')::smallint, 0))
    on conflict (survey_id, course_id) do update
      set priority = excluded.priority, has_failed = excluded.has_failed, failed_count = excluded.failed_count
    returning id into v_sel;

    delete from public.summer_selection_prereqs where selection_id = v_sel;
    insert into public.summer_selection_prereqs (selection_id, prerequisite_id, declared_approved)
    select v_sel, (d ->> 'prerequisite_id')::uuid, (d ->> 'declared_approved')::boolean
    from jsonb_array_elements(coalesce(v_course -> 'prerequisites', '[]')) d;
  end loop;

  return v_survey;
end $$;

-- ---------- 3) Aviso de mínimo una sola vez ----------
alter table public.summer_demand_counts add column if not exists min_notified_at timestamptz;

-- Marca como avisados los cursos que ya llegaron al mínimo antes de esta migración
update public.summer_demand_counts d
   set min_notified_at = now()
 where d.min_notified_at is null
   and d.interested >= coalesce(
         (select scs.min_interested from public.summer_course_settings scs
           where scs.period_id = d.period_id and scs.course_id = d.course_id),
         (select ap.default_min_interested from public.academic_periods ap where ap.id = d.period_id));

-- Avisa a los interesados de un curso que alcanzó el mínimo (uso interno)
create or replace function public.notify_course_minimum(p_period_id uuid, p_course_id uuid, p_min int)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.notify(
    array(select ss.student_id from public.summer_selections sel
          join public.summer_surveys ss on ss.id = sel.survey_id
          where ss.period_id = p_period_id and sel.course_id = p_course_id),
    'demanda', 'Curso con demanda mínima',
    (select c.code || ' ' || c.name from public.courses c where c.id = p_course_id)
      || ' alcanzó ' || p_min || ' interesados. La apertura aún depende de la facultad.',
    '/verano');
end $$;
revoke execute on function public.notify_course_minimum(uuid, uuid, int) from public, anon, authenticated;

drop trigger if exists summer_demand_minimum on public.summer_demand_counts;

create or replace function public.notify_summer_minimum()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_min int;
begin
  if new.min_notified_at is not null then return new; end if;
  if tg_op = 'UPDATE' and new.interested <= old.interested then return new; end if;

  select coalesce(scs.min_interested, ap.default_min_interested) into v_min
  from public.academic_periods ap
  left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = new.course_id
  where ap.id = new.period_id;

  if new.interested >= v_min then
    new.min_notified_at := now();
    -- El alumno que acaba de entrar ya está en summer_selections (trigger AFTER de selections)
    perform public.notify_course_minimum(new.period_id, new.course_id, v_min);
  end if;
  return new;
end $$;

create trigger summer_demand_minimum
  before insert or update of interested on public.summer_demand_counts
  for each row execute function public.notify_summer_minimum();

-- ---------- 4) El admin baja el mínimo ----------
create or replace function public.notify_minimum_lowered()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_min int;
begin
  select coalesce(new.min_interested, ap.default_min_interested) into v_min
  from public.academic_periods ap where ap.id = new.period_id;

  update public.summer_demand_counts d
     set min_notified_at = now()
   where d.period_id = new.period_id and d.course_id = new.course_id
     and d.min_notified_at is null and d.interested >= v_min;
  if found then
    perform public.notify_course_minimum(new.period_id, new.course_id, v_min);
  end if;
  return null;
end $$;

create trigger summer_course_settings_minimum
  after insert or update of min_interested on public.summer_course_settings
  for each row execute function public.notify_minimum_lowered();
