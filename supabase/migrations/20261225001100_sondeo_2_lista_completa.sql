-- Sondeo 2 con la lista completa: el alumno ve y puede elegir los mismos cursos que en el sondeo 1,
-- no solo los abiertos. Los que nadie abre no se abren en el recuento y sus alumnos entran al plazo de cambio.

-- 1. Lista: todos los que le corresponden, con el estado de cada uno (primero los abiertos)
drop function public.summer_round2_options(uuid);
create function public.summer_round2_options(p_period_id uuid)
 RETURNS TABLE(course_id uuid, course_code text, course_name text, credits integer, cycle smallint, course_type text, prerequisites jsonb, interested integer, min_interested integer, selected boolean, locked boolean, declared_prereqs uuid[], has_failed boolean, failed_count integer, sections jsonb, course_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $$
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
         coalesce(m.has_failed, false), coalesce(m.failed_count, 0)::int,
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
    and (st.status = 'confirmado' or per.state::text <> 'cursos_confirmados')
  order by case st.status when 'confirmado' then 0 when 'descartado' then 2 else 1 end, v.cycle nulls last, c.code
$$;

revoke all on function public.summer_round2_options(uuid) from public, anon;
grant execute on function public.summer_round2_options(uuid) to authenticated;

-- 2. Guardar: cualquiera que le corresponda, menos los descartados por el admin
do $do$
declare def text := pg_get_functiondef('public.submit_summer_round2'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$    if not exists (select 1 from public.summer_course_settings scs
                   join public.sections s$a$, $b$    if v_round = 2 then
      -- Puede elegir también un curso que todavía no se abre; solo no los que el admin descartó
      if exists (select 1 from public.summer_course_settings scs
                 where scs.period_id = p_period_id and scs.course_id = v_course and scs.status = 'descartado') then
        raise exception '% no se abre este verano', coalesce(v_name, 'El curso');
      end if;
    elsif not exists (select 1 from public.summer_course_settings scs
                   join public.sections s$b$),
    (2, $a$  -- Los cursos del sondeo 1 que no se abren no se tocan: no son parte de esta decisión.
$a$, $b$  -- Su respuesta es completa: cuenta solo en los cursos que envía, se abran ya o todavía no.
$b$),
    (3, $a$       and (se.withdrawn_at is null) is distinct from (se.course_id = any (v_ids))
       and exists (select 1 from public.summer_course_settings scs
                   where scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado');$a$, $b$       and (se.withdrawn_at is null) is distinct from (se.course_id = any (v_ids));$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'submit_summer_round2 cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- 3. Corregir créditos: también se revisan los cursos que todavía no se abren
do $do$
declare def text := pg_get_functiondef('public.save_summer_round2_credits'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$  join public.summer_course_settings scs
    on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
$a$, $b$  left join public.summer_course_settings scs
    on scs.period_id = p_period_id and scs.course_id = se.course_id
$b$),
    (2, $a$  where se.survey_id = v_survey and se.withdrawn_at is null
$a$, $b$  where se.survey_id = v_survey and se.withdrawn_at is null and scs.status is distinct from 'descartado'
$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'save_summer_round2_credits cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- 4. Recuento: los que nadie abrió y tienen alumnos se descartan, con aviso y plazo para cambiar
do $do$
declare def text := pg_get_functiondef('public.set_period_state'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$             filter (where coalesce(d.interested, 0) < coalesce(scs.min_interested, v.default_min_interested))
      into missing
    from public.summer_course_settings scs
    join public.courses c on c.id = scs.course_id
    left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
    where scs.period_id = p_period_id and scs.status = 'confirmado'
    having bool_or(coalesce(d.interested, 0) >= coalesce(scs.min_interested, v.default_min_interested));$a$, $b$             filter (where scs.status is distinct from 'confirmado'
                        or coalesce(d.interested, 0) < coalesce(scs.min_interested, v.default_min_interested))
      into missing
    from public.courses c
    left join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = c.id
    left join public.summer_demand_counts d on d.period_id = p_period_id and d.course_id = c.id
    where scs.status = 'confirmado' or d.interested > 0
    having bool_or(scs.status = 'confirmado'
                   and coalesce(d.interested, 0) >= coalesce(scs.min_interested, v.default_min_interested));$b$),
    (2, $a$raise exception 'No llegan al mínimo: %. Antes$a$, $b$raise exception 'Estos cursos no se abrirían: %. Antes$b$),
    (3, $a$      select scs.course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
             coalesce(scs.min_interested, v.default_min_interested) as m
      from public.summer_course_settings scs
      join public.courses c on c.id = scs.course_id
      left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
      where scs.period_id = p_period_id and scs.status = 'confirmado'
    loop
      if r.n < r.m then
        update public.summer_course_settings
           set status = 'descartado', sections_opened = null, dropped_at = now(), updated_at = now(),
               note = format('No alcanzó el mínimo en el sondeo 2 (%s de %s)', r.n, r.m)
         where period_id = p_period_id and course_id = r.course_id;
$a$, $b$      select c.id as course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
             coalesce(scs.min_interested, v.default_min_interested) as m,
             scs.status is not distinct from 'confirmado' as opened
      from public.courses c
      left join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = c.id
      left join public.summer_demand_counts d on d.period_id = p_period_id and d.course_id = c.id
      where scs.status = 'confirmado' or d.interested > 0
    loop
      if not r.opened then
        -- Nadie lo abrió: no se abre aunque tenga votos, y sus alumnos pueden pasar a otro
        insert into public.summer_course_settings (period_id, course_id, status, dropped_at, note)
        values (p_period_id, r.course_id, 'descartado', now(), format('No se abrió durante el sondeo 2 (%s alumnos)', r.n))
        on conflict (period_id, course_id) do update
          set status = 'descartado', dropped_at = now(), updated_at = now(), note = excluded.note;
        perform public.notify(
          array(select sv.student_id from public.summer_selections se
                join public.summer_surveys sv on sv.id = se.survey_id
                where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
          'sondeo', r.name || ' no se abrirá este verano',
          'La facultad no abrió este curso.' || coalesce(v_change, ''), '/verano');
      elsif r.n < r.m then
        update public.summer_course_settings
           set status = 'descartado', sections_opened = null, dropped_at = now(), updated_at = now(),
               note = format('No alcanzó el mínimo en el sondeo 2 (%s de %s)', r.n, r.m)
         where period_id = p_period_id and course_id = r.course_id;
$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'set_period_state cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- 5. Aviso al admin cuando un curso sin abrir llega al mínimo durante el sondeo 2
do $do$
declare def text := pg_get_functiondef('public.notify_course_minimum'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$    '/verano');
end$a$, $b$    '/verano');

  -- Sondeo 2: un curso que nadie ha abierto llegó al mínimo, lo decide el administrador
  if exists (select 1 from public.academic_periods where id = p_period_id and state::text = 'confirmacion_final')
     and not exists (select 1 from public.summer_course_settings
                     where period_id = p_period_id and course_id = p_course_id and status in ('confirmado', 'descartado')) then
    perform public.notify(
      array(select id from public.profiles where role = 'admin' and is_active),
      'demanda', 'Un curso sin abrir llegó al mínimo',
      (select public.pretty_course_name(c.name) from public.courses c where c.id = p_course_id)
        || ' ya tiene ' || p_min || ' alumnos. Ábrelo y asigna docente antes del recuento; si no, no se abre.',
      '/admin/verano');
  end if;
end$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'notify_course_minimum cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;
