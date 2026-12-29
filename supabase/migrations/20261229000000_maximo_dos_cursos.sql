-- =====================================================================
-- SICHA · Verano: máximo 2 cursos por alumno y como mucho 1 de adelanto
-- (nuevo reglamento, Helfer 29 dic)
-- =====================================================================
-- Reemplaza el límite de 11 créditos. Vale en el sondeo 1, el sondeo 2 y el plazo de cambio.
-- Adelanto: curso obligatorio de un ciclo mayor que el ciclo relativo. Solo se ofrece el ciclo
-- siguiente, y solo si el periodo tiene «Adelantar cursos» habilitado. Los electivos no tienen ciclo.
-- No toca lo ya guardado: quien tiene 3 cursos los conserva hasta que quite uno; mientras tanto
-- no puede guardar otra selección que pase del máximo.

comment on column public.academic_periods.max_courses_per_student is 'Verano: máximo de cursos por alumno';
comment on column public.academic_periods.max_credits_per_student is 'Sin uso desde el 29 dic 2026: reemplazada por max_courses_per_student';

-- Cursos de p_ids que para el alumno son adelanto, o null si no pasan de uno
create function public.summer_extra_advances(p_period_id uuid, p_ids uuid[]) returns text
language sql stable security definer set search_path = ''
as $$
  select case when count(*) > 1 then string_agg(public.pretty_course_name(v.course_name), ' y ' order by v.course_code) end
    from public.my_academic_context(p_period_id) ctx
    join public.v_plan_courses v on v.school_id = ctx.school_id
   where v.course_id = any (p_ids) and v.course_type = 'obligatorio' and v.cycle > ctx.relative_cycle
$$;
revoke all on function public.summer_extra_advances(uuid, uuid[]) from public, anon, authenticated;

do $do$
declare def text; r record;
begin
  for r in select * from (values
    ('submit_summer_survey',
     $a$  select coalesce(sum(credits), 0) into v_credits from public.courses where id = any (v_ids);
  if v_credits > v_period.max_credits_per_student then
    raise exception 'Tus cursos suman % créditos y en verano puedes llevar como máximo %', v_credits, v_period.max_credits_per_student;
  end if;
$a$, $b$  if cardinality(v_ids) > v_period.max_courses_per_student then
    raise exception 'En verano puedes llevar como máximo % cursos. Quita uno y vuelve a guardar.', v_period.max_courses_per_student;
  end if;
$b$),
    -- Ya con los créditos declarados: de ellos sale el ciclo relativo
    ('submit_summer_survey',
     $a$  -- Validar cada curso contra el plan y el ciclo relativo (ya con los créditos declarados)
$a$, $b$  v_missing := public.summer_extra_advances(p_period_id, v_ids);
  if v_missing is not null then
    raise exception 'Solo puedes adelantar un curso del ciclo siguiente: elige entre %.', v_missing;
  end if;

  -- Validar cada curso contra el plan y el ciclo relativo (ya con los créditos declarados)
$b$),
    ('submit_summer_survey',
     $a$Quítalo de tu selección y vuelve a guardar los créditos.', v_missing;
    end if;
$a$, $b$Quítalo de tu selección y vuelve a guardar los créditos.', v_missing;
    end if;
    v_missing := public.summer_extra_advances(p_period_id,
      array(select s.course_id from public.summer_selections s where s.survey_id = v_survey and s.withdrawn_at is null));
    if v_missing is not null then
      raise exception 'Con esos créditos, % serían del ciclo siguiente y solo puedes adelantar uno. Quita uno de tu selección y vuelve a guardar los créditos.', v_missing;
    end if;
$b$),
    ('submit_summer_survey', $a$  v_credits int;
$a$, ''),
    ('submit_summer_round2',
     $a$  select coalesce(sum(credits), 0) into v_credits from public.courses where id = any (v_ids);
  if v_credits > v_period.max_credits_per_student then
    raise exception 'Tus cursos suman % créditos y en verano puedes llevar como máximo %', v_credits, v_period.max_credits_per_student;
  end if;
$a$, $b$  if cardinality(v_ids) > v_period.max_courses_per_student then
    raise exception 'En verano puedes llevar como máximo % cursos. Quita uno y vuelve a guardar.', v_period.max_courses_per_student;
  end if;
  v_missing := public.summer_extra_advances(p_period_id, v_ids);
  if v_missing is not null then
    raise exception 'Solo puedes adelantar un curso del ciclo siguiente: elige entre %.', v_missing;
  end if;
$b$),
    ('submit_summer_round2', $a$  v_credits int;
$a$, '')
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> 1 then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 80);
    end if;
    execute replace(def, r.antes, r.despues);
  end loop;
end $do$;
