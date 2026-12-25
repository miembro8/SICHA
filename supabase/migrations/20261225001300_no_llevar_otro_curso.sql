-- Verano, después de la decisión final.
-- 1. El alumno de un curso que no se abrió puede decidir que no lleva otro. Se guarda cuándo respondió
--    en el plazo para cambiar, para distinguirlo de quien no respondió.
-- 2. El docente no puede compartir ni enviar un horario vacío o de cursos que no se abren.

alter table public.summer_surveys add column change_confirmed_at timestamptz;
comment on column public.summer_surveys.change_confirmed_at is
  'Cuándo respondió en el plazo para cambiar de curso (cambió o decidió no llevar otro). Nulo: no respondió.';

-- Quienes ya respondieron en un plazo abierto antes de este cambio
update public.summer_surveys sv set change_confirmed_at = sv.final_confirmed_at
 where sv.final_confirmed_at > (select max(h.created_at) from public.period_state_history h
                                 where h.period_id = sv.period_id and h.to_state::text = 'cursos_confirmados');

do $do$
declare def text := pg_get_functiondef('public.submit_summer_round2'::regproc); nuevo text;
begin
  nuevo := replace(def,
    $a$  update public.summer_surveys set final_confirmed_at = now(), updated_at = now() where id = v_survey;$a$,
    $b$  -- En el plazo de cambio se guarda aparte: así se sabe quién decidió no llevar otro y quién no respondió
  update public.summer_surveys
     set final_confirmed_at  = case when v_round = 2 then now() else final_confirmed_at end,
         change_confirmed_at = case when v_round = 3 then now() else change_confirmed_at end,
         updated_at = now()
   where id = v_survey;$b$);
  if nuevo = def then raise exception 'submit_summer_round2 cambió: revisar el reemplazo'; end if;
  execute nuevo;
end $do$;

-- Alumnos de cursos que no se abrieron y qué respondió cada uno (solo el administrador)
create function public.summer_change_answers(p_period_id uuid)
returns table(student_id uuid, student_name text, student_code text, dropped text, new_courses text, answer text, answered_at timestamptz)
language sql stable security definer set search_path to ''
as $$
  select p.id, p.full_name, p.code, x.dropped, x.added,
         case when x.added is not null then 'cambio'
              when sv.change_confirmed_at is not null then 'no_lleva'
              else 'sin_respuesta' end,
         sv.change_confirmed_at
  from public.academic_periods ap
  join public.summer_surveys sv on sv.period_id = ap.id
  join public.profiles p on p.id = sv.student_id
  cross join lateral (
    select string_agg(public.pretty_course_name(c.name), ', ' order by c.name)
             filter (where scs.status = 'descartado' and scs.dropped_at is not null) as dropped,
           string_agg(public.pretty_course_name(c.name), ', ' order by c.name)
             filter (where scs.status = 'confirmado' and (se.round = 3 or se.readded_at is not null)) as added
    from public.summer_selections se
    join public.courses c on c.id = se.course_id
    join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = se.course_id
    where se.survey_id = sv.id and se.withdrawn_at is null
  ) x
  where ap.id = p_period_id and ap.type = 'verano' and ap.state::text in ('cursos_confirmados', 'horario_publicado')
    and x.dropped is not null and public.is_admin()
  order by p.full_name
$$;
revoke all on function public.summer_change_answers(uuid) from public, anon;
grant execute on function public.summer_change_answers(uuid) to authenticated;

-- Compartir: con todos sus cursos sin abrir no hay nada que compartir
do $do$
declare def text := pg_get_functiondef('public.share_summer_proposal'::regproc); nuevo text;
begin
  nuevo := replace(def,
    $a$  select string_agg(distinct public.pretty_course_name(c.name), ', ') into bad
$a$,
    $b$  if not exists (select 1 from public.sections s where s.period_id = v.period_id and s.teacher_id = v.teacher_id and s.is_open) then
    raise exception 'Ninguno de tus cursos se abre este verano: no hay horario que compartir';
  end if;

  select string_agg(distinct public.pretty_course_name(c.name), ', ') into bad
$b$);
  if nuevo = def then raise exception 'share_summer_proposal cambió: revisar el reemplazo'; end if;
  execute nuevo;
end $do$;

-- Enviar: solo en verano, cada curso que se abre debe tener horario
do $do$
declare def text := pg_get_functiondef('public.transition_proposal'::regproc); nuevo text;
begin
  nuevo := replace(def,
    $a$    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;
$a$,
    $b$    if prev <> 'borrador' then raise exception 'Solo se envía desde borrador'; end if;
    if (select type from public.academic_periods where id = v.period_id) = 'verano' then
      if not exists (select 1 from public.sections x where x.period_id = v.period_id and x.teacher_id = v.teacher_id and x.is_open) then
        raise exception 'Ninguno de tus cursos se abre este verano: no hay horario que enviar';
      end if;
      select string_agg(distinct public.pretty_course_name(k.name), ', ') into v_new
      from public.sections x join public.courses k on k.id = x.course_id
      where x.period_id = v.period_id and x.teacher_id = v.teacher_id and x.is_open
        and not exists (select 1 from public.proposal_slots ps where ps.proposal_id = v.id and ps.section_id = x.id);
      if v_new is not null then raise exception 'Falta poner el horario de: %', v_new; end if;
    end if;
$b$);
  if nuevo = def then raise exception 'transition_proposal cambió: revisar el reemplazo'; end if;
  execute nuevo;
end $do$;
