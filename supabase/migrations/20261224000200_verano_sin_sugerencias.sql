-- SICHA · El verano ya no tiene etapa de sugerencias (Helfer, 23 dic)
-- Flujo: el docente comparte su horario → el alumno confirma o se retira → recuento →
-- horario final → el admin publica. El ciclo regular no cambia.
-- El valor 'sugerencias' de period_state queda sin uso (Postgres no permite quitar valores de un enum).

drop function if exists public.submit_summer_suggestion(uuid, uuid, smallint, time, time, text);
drop function if exists public.delete_summer_suggestion(uuid, uuid);
drop function if exists public.resolve_summer_suggestions(uuid, uuid, smallint, time, time, boolean, text);
drop function if exists public.summer_suggestion_groups(uuid);
drop table if exists public.summer_suggestions;

create or replace function public.set_period_state(
  p_period_id uuid, p_state public.period_state, p_comment text default null)
returns public.academic_periods language plpgsql security definer set search_path = ''
as $$
declare
  v    public.academic_periods;
  prev text;
  r    record;
  missing text;
  participants uuid[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  if p_state::text = 'sugerencias' then raise exception 'El verano ya no tiene etapa de sugerencias'; end if;

  select * into v from public.academic_periods where id = p_period_id;
  if not found then raise exception 'Periodo no encontrado'; end if;
  prev := v.state::text;

  -- Después de esta etapa el docente ya no puede compartir: el alumno decidiría sin ver el horario
  if v.type = 'verano' and p_state::text = 'confirmacion_final' and prev = 'cursos_en_evaluacion' then
    select string_agg(format('%s · Sección %s (%s)', public.pretty_course_name(c.name), s.code,
                             coalesce(pr.full_name, s.teacher_name, 'sin docente')), ', ' order by c.name, s.code)
      into missing
    from public.sections s
    join public.courses c on c.id = s.course_id
    left join public.profiles pr on pr.id = s.teacher_id
    where s.period_id = p_period_id and s.is_open
      and not exists (select 1 from public.schedule_proposals p
                      join public.proposal_slots ps on ps.proposal_id = p.id and ps.section_id = s.id
                      where p.period_id = p_period_id and p.teacher_id = s.teacher_id
                        and p.status = 'borrador' and p.shared_at is not null);
    if missing is not null then
      raise exception 'Falta que compartan su horario con los alumnos: %', missing;
    end if;
  end if;

  update public.academic_periods set state = p_state where id = p_period_id returning * into v;

  update public.period_state_history set comment = p_comment
   where id = (select max(id) from public.period_state_history where period_id = p_period_id);

  participants := array(select student_id from public.summer_surveys where period_id = p_period_id);

  if v.type = 'verano' and p_state::text = 'cursos_confirmados' and prev = 'confirmacion_final' then
    for r in
      select scs.course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
             coalesce(scs.min_interested, v.default_min_interested) as m
      from public.summer_course_settings scs
      join public.courses c on c.id = scs.course_id
      left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
      where scs.period_id = p_period_id and scs.status = 'confirmado'
    loop
      if r.n < r.m then
        update public.summer_course_settings
           set status = 'descartado', sections_opened = null, updated_at = now(),
               note = format('No alcanzó el mínimo tras la confirmación final (%s de %s)', r.n, r.m)
         where period_id = p_period_id and course_id = r.course_id;
        update public.sections set is_open = false where period_id = p_period_id and course_id = r.course_id;
        perform public.notify(
          array(select teacher_id from public.sections where period_id = p_period_id and course_id = r.course_id)
          || array(select sv.student_id from public.summer_selections se
                   join public.summer_surveys sv on sv.id = se.survey_id
                   where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
          'sondeo', r.name || ' no se abrirá este verano',
          format('Tras la confirmación final quedaron %s de %s alumnos necesarios.', r.n, r.m), '/verano');
      else
        perform public.notify(
          array(select teacher_id from public.sections where period_id = p_period_id and course_id = r.course_id and is_open),
          'propuesta', r.name || ' se abre: ya puedes enviar tu horario final',
          format('Quedaron %s alumnos tras la confirmación final.', r.n), '/docente/horario');
      end if;
    end loop;
  end if;

  if p_state::text = 'confirmacion_final' then
    perform public.notify(participants, 'sondeo', v.name || ': confirmación final',
      'Mira el horario que propone el docente y confirma si te quedas o te retiras de cada curso.' ||
        coalesce(' Cierra el ' || to_char(v.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), ''),
      '/verano');
  elsif p_state::text in ('sondeo_abierto', 'sondeo_cerrado', 'cursos_confirmados', 'horario_publicado') then
    perform public.notify(
      case when v.type = 'verano' and p_state::text in ('cursos_confirmados', 'horario_publicado')
           then participants
           else array(select id from public.profiles where role = 'student' and is_active) end,
      case when v.type = 'verano' then 'sondeo' else 'horario' end,
      v.name || ': ' || replace(p_state::text, '_', ' '),
      case p_state::text
        when 'sondeo_abierto' then 'Ya puedes elegir tus cursos.' ||
             coalesce(' Cierra el ' || to_char(v.survey_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI'), '')
        when 'sondeo_cerrado' then 'El sondeo cerró. Ya no se aceptan cambios.'
        when 'cursos_confirmados' then 'Revisa qué cursos se abrirán.'
        else case when v.type = 'verano' then 'Ya está tu horario guía de verano.'
                  else 'El horario oficial ya está publicado.' end end,
      case when v.type = 'verano' then '/verano' else '/horarios' end);
  end if;
  return v;
end $$;

create or replace function public.share_summer_proposal(p_proposal_id uuid)
returns public.schedule_proposals language plpgsql security definer set search_path = ''
as $$
declare
  v   public.schedule_proposals;
  per public.academic_periods;
  bad text;
begin
  select * into v from public.schedule_proposals where id = p_proposal_id for update;
  if not found then raise exception 'Propuesta no encontrada'; end if;
  if v.teacher_id <> auth.uid() and not public.is_admin() then raise exception 'Solo el docente puede compartirla'; end if;
  if v.status <> 'borrador' then raise exception 'Solo se comparte un borrador'; end if;
  select * into per from public.academic_periods where id = v.period_id;
  if per.type <> 'verano' then raise exception 'Compartir con alumnos es solo del verano'; end if;
  if per.state::text <> 'cursos_en_evaluacion' then
    raise exception 'Ahora no se puede compartir el horario (etapa: %)', replace(per.state::text, '_', ' ');
  end if;

  select string_agg(c.code || ' ' || s.code, ', ') into bad
  from public.sections s join public.courses c on c.id = s.course_id
  where s.period_id = v.period_id and s.teacher_id = v.teacher_id and s.is_open
    and not exists (select 1 from public.proposal_slots ps where ps.proposal_id = v.id and ps.section_id = s.id);
  if bad is not null then raise exception 'Falta poner el horario de: %', bad; end if;

  if exists (select 1 from public.check_proposal(v.id) where conflict_type = 'aula_ocupada') then
    raise exception 'Hay un aula ocupada a esa hora. Revisa la lista de cruces.';
  end if;
  select message into bad from public.summer_check_internal(v.id) where severity = 'regla' limit 1;
  if bad is not null then raise exception '%', bad; end if;

  update public.schedule_proposals set shared_at = now(), updated_at = now()
   where id = v.id returning * into v;
  return v;
end $$;

create or replace function public.summer_guard_submit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  per public.academic_periods;
  bad text;
begin
  if not (old.status = 'borrador' and new.status = 'aprobada') then return new; end if;
  select * into per from public.academic_periods where id = new.period_id;
  if per.type <> 'verano' then return new; end if;

  if per.state::text <> 'cursos_confirmados' then
    raise exception 'En verano se envía el horario después de la confirmación final de los alumnos';
  end if;
  if new.shared_at is null then
    raise exception 'Primero comparte tu horario con los alumnos';
  end if;
  select string_agg(distinct c.code, ', ') into bad
  from public.proposal_slots ps
  join public.sections s on s.id = ps.section_id
  join public.courses c on c.id = s.course_id
  left join public.summer_course_settings scs on scs.period_id = s.period_id and scs.course_id = s.course_id
  where ps.proposal_id = new.id and (not s.is_open or coalesce(scs.status::text, '') <> 'confirmado');
  if bad is not null then raise exception 'Estos cursos no se abren: %. Quítalos de tu propuesta.', bad; end if;
  select message into bad from public.summer_check_internal(new.id) where severity = 'regla' limit 1;
  if bad is not null then raise exception '%', bad; end if;
  return new;
end $$;

alter table public.academic_periods drop column if exists suggestions_close_at;
