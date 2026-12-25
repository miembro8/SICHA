-- Verano: los cursos descartados desaparecen de la lista del alumno (sondeos 1 y 2) y quien ya lo había
-- elegido recibe un aviso; la «decisión final de cursos» se puede revisar antes de aplicarla.

-- 1. Cursos que puede elegir: sin los descartados por el admin
create or replace function public.my_eligible_courses(p_period_id uuid default null)
returns table(course_id uuid, course_code text, course_name text, credits integer, cycle smallint, course_type public.plan_course_type, prerequisites jsonb)
language sql stable security definer set search_path to ''
as $$
  select v.course_id, v.course_code, v.course_name, v.credits, v.cycle, v.course_type, v.prerequisites
  from public.my_academic_context(p_period_id) ctx
  join public.v_plan_courses v on v.school_id = ctx.school_id
  where ((v.course_type = 'obligatorio'
          and v.cycle <= ctx.relative_cycle
              + case when (select p.allow_advance from public.academic_periods p where p.id = p_period_id) then 1 else 0 end)
      or (v.course_type <> 'obligatorio' and ctx.relative_cycle >= 6))
    and not exists (select 1 from public.summer_course_settings scs
                    where scs.period_id = p_period_id and scs.course_id = v.course_id and scs.status = 'descartado')
  order by v.cycle nulls last, v.course_code
$$;

do $do$
declare def text := pg_get_functiondef('public.summer_round2_options'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$    and (st.status = 'confirmado' or per.state::text <> 'cursos_confirmados')
$a$, $b$    and st.status <> 'descartado'
    and (st.status = 'confirmado' or per.state::text <> 'cursos_confirmados')
$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'summer_round2_options cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- 2. Sondeo 1: un curso descartado no se puede guardar, y no impide corregir los créditos
do $do$
declare def text := pg_get_functiondef('public.submit_summer_survey'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$      and s.withdrawn_at is null
      and not exists (select 1 from public.my_eligible_courses$a$, $b$      and s.withdrawn_at is null
      and not exists (select 1 from public.summer_course_settings scs
                      where scs.period_id = p_period_id and scs.course_id = s.course_id and scs.status = 'descartado')
      and not exists (select 1 from public.my_eligible_courses$b$),
    (2, $a$    if not exists (select 1 from public.my_eligible_courses(p_period_id) e
                   where$a$, $b$    if exists (select 1 from public.summer_course_settings scs
               where scs.period_id = p_period_id and scs.course_id = (v_course ->> 'course_id')::uuid
                 and scs.status = 'descartado') then
      raise exception '% no se abre este verano. Elige otro curso.',
        (select public.pretty_course_name(name) from public.courses where id = (v_course ->> 'course_id')::uuid);
    end if;
    if not exists (select 1 from public.my_eligible_courses(p_period_id) e
                   where$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'submit_summer_survey cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- 3. Descartar: avisa a los alumnos que lo habían elegido y a sus docentes, y lo saca de los borradores
do $do$
declare def text := pg_get_functiondef('public.decide_summer_course'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$  if not p_open then
    insert$a$, $b$  if not p_open then
    if not exists (select 1 from public.summer_course_settings
                   where period_id = p_period_id and course_id = p_course_id and status = 'descartado') then
      perform public.notify(
        array(select teacher_id from public.sections
              where period_id = p_period_id and course_id = p_course_id and is_open and teacher_id is not null),
        'sondeo', (select public.pretty_course_name(name) from public.courses where id = p_course_id) || ' no se abrirá este verano',
        'El administrador descartó el curso. Ya no necesitas armar su horario.', '/docente/horario');
      perform public.notify(
        array(select sv.student_id from public.summer_selections se
              join public.summer_surveys sv on sv.id = se.survey_id
              where sv.period_id = p_period_id and se.course_id = p_course_id and se.withdrawn_at is null),
        'sondeo', (select public.pretty_course_name(name) from public.courses where id = p_course_id) || ' no se abrirá este verano',
        case when v_period.state::text in ('sondeo_abierto', 'confirmacion_final') then 'Ya no está en la lista. Puedes elegir otro curso.'
             when v_period.state::text in ('sondeo_cerrado', 'cursos_en_evaluacion') then 'Podrás elegir otro curso en el sondeo 2.'
             else 'Revisa en «Ciclo de verano» si puedes pasar a otro curso.' end, '/verano');
    end if;
    -- Fuera del horario del docente: si no, no podría enviar el de sus otros cursos
    delete from public.proposal_slots ps
     using public.schedule_proposals p, public.sections s
     where p.id = ps.proposal_id and p.status = 'borrador' and p.period_id = p_period_id
       and s.id = ps.section_id and s.course_id = p_course_id;
    insert$b$),
    (2, $a$    update public.sections set is_open = false where period_id = p_period_id and course_id = p_course_id;
    return;$a$, $b$    update public.sections set is_open = false where period_id = p_period_id and course_id = p_course_id;
    -- Después de la decisión final, sus alumnos entran al plazo para cambiar de curso
    if v_period.state::text = 'cursos_confirmados' then
      update public.summer_course_settings set dropped_at = coalesce(dropped_at, now())
       where period_id = p_period_id and course_id = p_course_id;
    end if;
    return;$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'decide_summer_course cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- 4. Decisión final: sin docente propuesto no se abre, y el plazo solo hace falta si hay alumnos afectados
do $do$
declare def text := pg_get_functiondef('public.set_period_state'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$             filter (where scs.status is distinct from 'confirmado'
                        or coalesce(d.interested, 0) < coalesce(scs.min_interested, v.default_min_interested))$a$, $b$             filter (where d.interested > 0
                       and (scs.status is distinct from 'confirmado'
                            or not exists (select 1 from public.sections s where s.period_id = p_period_id and s.course_id = c.id and s.is_open)
                            or d.interested < coalesce(scs.min_interested, v.default_min_interested)))$b$),
    (2, $a$    having bool_or(scs.status = 'confirmado'
                   and$a$, $b$    having bool_or(scs.status = 'confirmado'
                   and exists (select 1 from public.sections s where s.period_id = p_period_id and s.course_id = c.id and s.is_open)
                   and$b$),
    (3, $a$             scs.status is not distinct from 'confirmado' as opened$a$, $b$             scs.status is not distinct from 'confirmado'
               and exists (select 1 from public.sections s where s.period_id = p_period_id and s.course_id = c.id and s.is_open) as opened$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'set_period_state cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;

-- Qué pasaría con cada curso si el admin aplica ahora la decisión final. Mismas reglas que set_period_state.
create function public.summer_final_preview(p_period_id uuid)
returns table(course_id uuid, course_name text, teachers text, interested integer, min_interested integer, outcome text, reason text)
language sql stable security definer set search_path to ''
as $$
  with base as (
    select c.id, public.pretty_course_name(c.name) as name, scs.status::text as status, coalesce(d.interested, 0) as n,
           coalesce(scs.min_interested, ap.default_min_interested)::int as m, se.groups, se.teachers, se.pending
    from public.academic_periods ap
    cross join public.courses c
    left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = c.id
    left join public.summer_demand_counts d on d.period_id = ap.id and d.course_id = c.id
    cross join lateral (
      select count(*) as groups,
             string_agg(distinct coalesce(s.teacher_name, pr.full_name), ', ') as teachers,
             string_agg(distinct coalesce(s.teacher_name, pr.full_name, 'sin docente'), ', ')
               filter (where public.summer_section_status(s.id) <> 'publicado') as pending
      from public.sections s left join public.profiles pr on pr.id = s.teacher_id
      where s.period_id = ap.id and s.course_id = c.id and s.is_open
    ) se
    where ap.id = p_period_id and ap.type = 'verano' and public.is_admin()
      and (scs.status in ('confirmado', 'descartado') or d.interested > 0)
  )
  select id, name, teachers, n, m, x.outcome,
         case when x.outcome = 'falta_horario' then 'Llega al mínimo, pero falta que comparta su horario: ' || pending
              when x.outcome = 'se_abre' then 'Tiene docente, horario y llega al mínimo'
              when status = 'descartado' then 'Lo descartaste'
              when status is distinct from 'confirmado' or groups = 0 then 'No lo abriste: no tiene docente propuesto'
              else 'No llega al mínimo' end
  from base
  cross join lateral (
    select case when status is distinct from 'confirmado' or groups = 0 or n < m then 'no_se_abre'
                when pending is not null then 'falta_horario' else 'se_abre' end as outcome
  ) x
  order by case x.outcome when 'falta_horario' then 0 when 'se_abre' then 1 else 2 end, n desc, name
$$;
revoke all on function public.summer_final_preview(uuid) from public, anon;
grant execute on function public.summer_final_preview(uuid) to authenticated;

-- 5. «Recuento» pasa a llamarse «decisión final»
do $do$
declare def text := pg_get_functiondef('public.notify_course_minimum'::regproc); nuevo text; r record;
begin
  for r in select * from (values
    (1, $a$antes del recuento; si no$a$, $b$antes de la decisión final; si no$b$)
  ) t(n, antes, despues) order by n loop
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception 'notify_course_minimum cambió: revisar el reemplazo %', r.n; end if;
    def := nuevo;
  end loop;
  execute def;
end $do$;
