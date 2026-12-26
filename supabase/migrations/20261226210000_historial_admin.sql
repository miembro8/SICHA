-- SICHA · Historial para el admin: quién cambió qué y cuándo (Helfer, 26 dic)
-- audit_log ya guardaba periodos, cursos, horarios, pedidos, propuestas, créditos y perfiles.
-- Se suman las respuestas del sondeo, los horarios guardados, los bloques de las propuestas,
-- la lista de accesos, los docentes y los catálogos que faltaban. Solo el admin lo lee; nadie lo edita.

do $$
declare t text;
begin
  foreach t in array array[
    'summer_surveys', 'summer_selections', 'summer_selection_prereqs',
    'saved_schedules', 'saved_schedule_sections', 'proposal_slots',
    'accesos', 'docentes', 'classrooms', 'announcements', 'schools', 'study_plans'
  ] loop
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                    for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- «Cálculo Avanzado · Sección A»; si la sección ya se borró, se lee de su propio registro
create function public.audit_section_name(p_section_id text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(public.pretty_course_name(c.name), 'Curso') || ' · Sección ' || coalesce(s.d ->> 'code', '?')
  from (
    select coalesce(
      (select to_jsonb(x) from public.sections x where x.id::text = p_section_id),
      (select a.old_data from public.audit_log a
        where a.table_name = 'sections' and a.row_id = p_section_id and a.action = 'DELETE' limit 1)) as d
  ) s
  left join public.courses c on c.id::text = s.d ->> 'course_id'
$$;

-- Texto corto que identifica una fila del registro
create function public.audit_label(p_table text, d jsonb)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when d is null then null
    when p_table in ('summer_selections', 'summer_course_settings', 'plan_courses') then
      (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'course_id')
      || case d ->> 'commitment' when 'seguro' then ' (sí o sí)' when 'opcional' then ' (opcional)' else '' end
    when p_table = 'plan_prerequisites' then
      (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'course_id')
      || ' pide ' || (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'prerequisite_id')
    when p_table = 'summer_selection_prereqs' then
      (select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'prerequisite_id')
      || case when (d ->> 'declared_approved')::boolean then ' (declara haberlo aprobado)' else ' (declara no haberlo aprobado)' end
    when p_table = 'saved_schedule_sections' then public.audit_section_name(d ->> 'section_id')
    when p_table = 'sections' then
      coalesce((select public.pretty_course_name(c.name) from public.courses c where c.id::text = d ->> 'course_id'), 'Curso')
      || ' · Sección ' || (d ->> 'code') || coalesce(' · ' || (d ->> 'teacher_name'), '')
    when p_table in ('section_slots', 'proposal_slots') then
      public.audit_section_name(d ->> 'section_id') || ' · '
      || (array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[(d ->> 'day_of_week')::int]
      || ' ' || left(d ->> 'start_time', 5) || '–' || left(d ->> 'end_time', 5)
      || coalesce(' · ' || (d ->> 'category'), '')
      || coalesce(' · ' || (select cr.name from public.classrooms cr where cr.id::text = d ->> 'classroom_id'), '')
      || coalesce(' · ' || (d ->> 'teacher_name'), '')
    when p_table = 'change_requests' then
      public.audit_section_name(d ->> 'section_id')
      || coalesce(' · ' || (array['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'])[(d ->> 'proposed_day')::int]
                  || ' ' || left(d ->> 'proposed_start', 5) || '–' || left(d ->> 'proposed_end', 5), '')
      || coalesce(' · ' || (d ->> 'details'), '')
    when p_table = 'schedule_proposals' then
      'Horario de ' || coalesce((select pr.full_name from public.profiles pr where pr.id::text = d ->> 'teacher_id'), 'un docente')
      || coalesce(' · ' || (select ap.name from public.academic_periods ap where ap.id::text = d ->> 'period_id'), '')
    when p_table in ('summer_surveys', 'saved_schedules') then
      (select ap.name from public.academic_periods ap where ap.id::text = d ->> 'period_id')
      || coalesce(' · espera aprobar ' || (d ->> 'declared_recent_credits') || ' créditos', '')
    when p_table in ('profiles', 'accesos') then (d ->> 'full_name') || ' · ' || (d ->> 'email')
    when p_table = 'docentes' then d ->> 'full_name'
    when p_table = 'student_records' then
      (d ->> 'student_code')
      || coalesce(' · ' || (select a.full_name from public.accesos a where a.code = d ->> 'student_code'), '')
    when p_table = 'relative_cycle_ranges' then
      'Ciclo ' || (d ->> 'cycle') || coalesce(' · ' || (select s.code from public.schools s where s.id::text = d ->> 'school_id'), '')
    when p_table = 'courses' then public.pretty_course_name(d ->> 'name')
    when p_table = 'announcements' then d ->> 'title'
    else coalesce(d ->> 'name', d ->> 'code')
  end
$$;

-- Una entrada por acción (lo que una persona hizo en una misma operación), la más reciente primero.
-- Lo que se borra y se vuelve a guardar igual en la misma operación no cuenta como cambio.
create function public.admin_history(
  p_before timestamptz default null,
  p_role   text default null,      -- student, teacher, admin o sistema
  p_search text default null,      -- nombre, código o correo
  p_tables text[] default null,
  p_limit  int default 25
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_q   text := nullif(lower(trim(p_search)), '');
  v_lim int := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_out jsonb;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede ver el historial'; end if;

  with grupos as (
    select a.created_at as at, a.actor_id
    from public.audit_log a
    left join public.profiles p on p.id = a.actor_id
    where (p_before is null or a.created_at < p_before)
      and (p_tables is null or a.table_name = any (p_tables))
      and (p_role is null
           or (p_role = 'sistema' and a.actor_id is null)
           or p.role::text = p_role)
      and (a.action <> 'UPDATE'
           or (a.old_data - array['updated_at', 'updated_by']) is distinct from (a.new_data - array['updated_at', 'updated_by']))
      and (v_q is null
           or strpos(lower(concat_ws(' ', p.full_name, p.code, p.email)), v_q) > 0
           or strpos(lower(concat_ws(' ', coalesce(a.new_data, a.old_data) ->> 'full_name',
                                          coalesce(a.new_data, a.old_data) ->> 'student_code',
                                          coalesce(a.new_data, a.old_data) ->> 'email',
                                          case when a.table_name in ('profiles', 'accesos')
                                               then coalesce(a.new_data, a.old_data) ->> 'code' end)), v_q) > 0)
    group by a.created_at, a.actor_id
    order by a.created_at desc
    limit v_lim + 1
  ),
  pagina as (select * from grupos order by at desc limit v_lim),
  filas as (
    select g.at, g.actor_id, a.id, a.table_name, a.action, a.old_data, a.new_data,
           public.audit_label(a.table_name, a.old_data) as antes,
           public.audit_label(a.table_name, a.new_data) as despues
    from pagina g
    join public.audit_log a on a.created_at = g.at and a.actor_id is not distinct from g.actor_id
    where p_tables is null or a.table_name = any (p_tables)
  ),
  cambios as (
    -- agregado o quitado, descontando lo que quedó igual
    select f.at, f.actor_id, min(f.id) as id, f.table_name,
           case when sum(case f.action when 'INSERT' then 1 else -1 end) > 0 then 'INSERT' else 'DELETE' end as action,
           coalesce(f.despues, f.antes) as label, '[]'::jsonb as fields
    from filas f
    where f.action <> 'UPDATE'
    group by f.at, f.actor_id, f.table_name, coalesce(f.despues, f.antes)
    having sum(case f.action when 'INSERT' then 1 else -1 end) <> 0
    union all
    select f.at, f.actor_id, f.id, f.table_name, 'UPDATE', coalesce(f.despues, f.antes), d.fields
    from filas f
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object('field', k.key, 'from', k.o, 'to', k.n) order by k.key), '[]'::jsonb) as fields
      from (
        select n.key,
               case when n.key = 'school_id' then to_jsonb((select s.code from public.schools s where s.id::text = f.old_data ->> 'school_id'))
                    else f.old_data -> n.key end as o,
               case when n.key = 'school_id' then to_jsonb((select s.code from public.schools s where s.id::text = f.new_data ->> 'school_id'))
                    else n.value end as n
        from jsonb_each(f.new_data) n
        where n.value is distinct from f.old_data -> n.key
          and n.key not in ('id', 'created_at', 'updated_at', 'updated_by', 'resolved_by', 'resolved_at', 'submitted_at',
                            'proposal_key', 'commitment', 'priority', 'declared_recent_credits', 'day_of_week', 'start_time', 'end_time', 'category', 'teacher_name',
                            'name', 'full_name', 'email', 'title')
          and (n.key = 'school_id' or n.key not like '%\_id')
        union all
        select 'label', to_jsonb(f.antes), to_jsonb(f.despues) where f.antes is distinct from f.despues
      ) k
    ) d
    where f.action = 'UPDATE' and d.fields <> '[]'::jsonb
  ),
  numerados as (
    select c.*, row_number() over (partition by c.at, c.actor_id order by c.id) as rn,
           count(*) over (partition by c.at, c.actor_id) as total
    from cambios c
  )
  select jsonb_build_object(
    'entries', coalesce(jsonb_agg(jsonb_build_object(
        'at', g.at,
        'actor_id', g.actor_id,
        'actor_name', coalesce(p.full_name,
          (select a.old_data ->> 'full_name' from public.audit_log a
            where a.table_name = 'profiles' and a.row_id = g.actor_id::text and a.action = 'DELETE' limit 1)),
        'actor_code', p.code,
        'actor_role', p.role,
        'total', coalesce(i.total, 0),
        'items', coalesce(i.items, '[]'::jsonb)) order by g.at desc), '[]'::jsonb),
    'more', (select count(*) > v_lim from grupos))
  into v_out
  from pagina g
  left join public.profiles p on p.id = g.actor_id
  left join lateral (
    select max(n.total) as total,
           jsonb_agg(jsonb_build_object('table', n.table_name, 'action', n.action, 'label', n.label, 'fields', n.fields) order by n.rn) as items
    from numerados n
    where n.at = g.at and n.actor_id is not distinct from g.actor_id and n.rn <= 40
  ) i on true;
  return v_out;
end $$;

revoke execute on function public.audit_section_name(text) from public, anon, authenticated;
revoke execute on function public.audit_label(text, jsonb) from public, anon, authenticated;
revoke execute on function public.admin_history(timestamptz, text, text, text[], int) from public, anon;
grant execute on function public.admin_history(timestamptz, text, text, text[], int) to authenticated;
