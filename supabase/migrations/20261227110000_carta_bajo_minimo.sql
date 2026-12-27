-- Verano: abrir un curso con menos alumnos que su mínimo si hay una carta (Helfer, 27 dic).
--   · El admin marca que la carta existe. Desde ahí el curso no se cierra por falta de alumnos,
--     ni en la decisión final ni al cerrar la confirmación final. Solo se cierra si queda sin nadie.
--   · La carta se valida en persona: los alumnos marcados en SICHA y los de la carta deben coincidir.
--     El admin confirma la lista que vio, y desde ese momento esos alumnos quedan fijos: no quitan el curso
--     ni se retiran, y si no llenan sus datos igual siguen en la lista. Quien lo elige después, también.

alter table public.summer_course_settings add column letter_at timestamptz;
comment on column public.summer_course_settings.letter_at is
  'Cuándo marcó el admin que hay carta de los alumnos. Con carta no se cierra por quedar bajo el mínimo. Se cambia con set_summer_letter.';

-- Un curso que deja de estar abierto pierde la carta; si se abre de nuevo, se marca otra vez
create function public.summer_letter_only_open() returns trigger
language plpgsql set search_path to ''
as $$
begin
  if new.status::text <> 'confirmado' then new.letter_at := null; end if;
  return new;
end $$;
revoke all on function public.summer_letter_only_open() from public, anon, authenticated;
create trigger summer_course_settings_letter before insert or update on public.summer_course_settings
  for each row when (new.letter_at is not null) execute function public.summer_letter_only_open();

create function public.set_summer_letter(p_period_id uuid, p_course_id uuid, p_has_letter boolean, p_students uuid[] default null) returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per    public.academic_periods;
  v_name text;
  v_now  uuid[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id;
  if per.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if public.summer_is_final(p_period_id) then
    raise exception 'Los cursos del verano ya son definitivos: la carta ya no se puede marcar ni quitar';
  end if;

  update public.summer_course_settings
     set letter_at = case when p_has_letter then now() end, updated_by = auth.uid(), updated_at = now()
   where period_id = p_period_id and course_id = p_course_id and status = 'confirmado'
     and (letter_at is not null) is distinct from p_has_letter;
  if not found then
    if not exists (select 1 from public.summer_course_settings
                    where period_id = p_period_id and course_id = p_course_id and status = 'confirmado') then
      raise exception 'Primero abre el curso';
    end if;
    return;   -- ya estaba así: no se avisa otra vez
  end if;

  v_now := array(select sv.student_id from public.summer_selections se
                 join public.summer_surveys sv on sv.id = se.survey_id
                 where sv.period_id = p_period_id and se.course_id = p_course_id and se.withdrawn_at is null);
  if p_has_letter then
    if cardinality(v_now) = 0 then raise exception 'Ningún alumno tiene marcado este curso'; end if;
    -- La carta vale para la lista que el admin comparó, no para otra
    if not (v_now @> coalesce(p_students, '{}') and v_now <@ coalesce(p_students, '{}')) then
      raise exception 'La lista de alumnos cambió mientras la revisabas. Compárala otra vez con la carta.';
    end if;
  end if;

  select public.pretty_course_name(name) into v_name from public.courses where id = p_course_id;
  perform public.notify(v_now, 'sondeo',
    v_name || case when p_has_letter then ' se abre con carta' else ' ya no tiene carta' end,
    case when p_has_letter then 'Se abre aunque no llegue al mínimo de alumnos. Estás en la carta, así que tu lugar es fijo: ya no puedes quitar este curso ni retirarte.'
         else 'El curso solo se abre si llega a su mínimo de alumnos. Tu lugar ya no es fijo.' end,
    '/verano');
end $$;
revoke all on function public.set_summer_letter(uuid, uuid, boolean, uuid[]) from public, anon;
grant execute on function public.set_summer_letter(uuid, uuid, boolean, uuid[]) to authenticated;

-- El alumno no sale de un curso con carta, por ningún camino (sondeos, plazo de cambio, confirmación final)
create function public.summer_letter_guard() returns trigger
language plpgsql security definer set search_path to ''
as $$
declare
  v_period uuid;
  v_letter timestamptz;
begin
  select period_id into v_period from public.summer_surveys where id = old.survey_id and student_id = auth.uid();
  if v_period is not null then
    -- Con bloqueo: si el admin está marcando la carta, espera y ve el resultado
    select letter_at into v_letter from public.summer_course_settings
     where period_id = v_period and course_id = old.course_id for share;
    if v_letter is not null then
      raise exception '% se abre con carta y tu lugar ya es fijo: no puedes quitarlo ni retirarte',
        (select public.pretty_course_name(name) from public.courses where id = old.course_id);
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public.summer_letter_guard() from public, anon, authenticated;
create trigger summer_selections_letter_delete before delete on public.summer_selections
  for each row when (old.withdrawn_at is null) execute function public.summer_letter_guard();
create trigger summer_selections_letter_withdraw before update of withdrawn_at on public.summer_selections
  for each row when (old.withdrawn_at is null and new.withdrawn_at is not null) execute function public.summer_letter_guard();

-- ---------- Demanda: «has_letter» al final, para no rehacer la vista ----------
create or replace view public.v_summer_demand with (security_invoker = true) as
with counts as (
  select period_id, course_id, interested, sure, optional from public.summer_demand_counts
)
select
  ap.id                                                       as period_id,
  c.id                                                        as course_id,
  c.code                                                      as course_code,
  c.name                                                      as course_name,
  c.credits,
  coalesce(ct.interested, 0)                                  as interested,
  coalesce(scs.min_interested, ap.default_min_interested)     as min_interested,
  coalesce(scs.section_capacity, ap.default_section_capacity) as section_capacity,
  case
    when coalesce(ct.interested, 0) <  coalesce(scs.min_interested, ap.default_min_interested) then 'insuficiente'
    when coalesce(ct.interested, 0) =  coalesce(scs.min_interested, ap.default_min_interested) then 'minimo_alcanzado'
    else 'superior_al_minimo'
  end                                                         as demand_status,
  ceil(coalesce(ct.interested, 0)::numeric
       / coalesce(scs.section_capacity, ap.default_section_capacity))::int as projected_sections,
  coalesce(scs.status, 'en_sondeo')                           as course_status,
  ct.sure, ct.optional,
  scs.weekly_hours,
  round(8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1), 2) as price_total,
  round(8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1) / nullif(ct.interested, 0), 2) as price_per_student,
  scs.sections_opened                                         as open_groups,
  scs.letter_at is not null                                   as has_letter
from public.academic_periods ap
join counts ct                 on ct.period_id = ap.id
join public.courses c          on c.id = ct.course_id
left join public.summer_course_settings scs
       on scs.period_id = ap.id and scs.course_id = c.id
where ap.type = 'verano'
union all
-- Cursos configurados por el admin que aún no tienen interesados
select ap.id, c.id, c.code, c.name, c.credits, 0,
       coalesce(scs.min_interested, ap.default_min_interested),
       coalesce(scs.section_capacity, ap.default_section_capacity),
       'insuficiente', 0, scs.status,
       0, 0, scs.weekly_hours, round(8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1), 2), null,
       scs.sections_opened, scs.letter_at is not null
from public.summer_course_settings scs
join public.academic_periods ap on ap.id = scs.period_id
join public.courses c on c.id = scs.course_id
where not exists (
  select 1 from public.summer_demand_counts d
  where d.period_id = scs.period_id and d.course_id = scs.course_id);

-- ---------- Lo que pasará en la decisión final ----------
drop function public.summer_final_preview(uuid);
create function public.summer_final_preview(p_period_id uuid)
returns table (course_id uuid, course_name text, teachers text, interested integer, min_interested integer,
               outcome text, reason text, has_letter boolean)
language sql stable security definer set search_path to ''
as $$
  with base as (
    select c.id, public.pretty_course_name(c.name) as name, scs.status::text as status, coalesce(d.interested, 0) as n,
           coalesce(scs.min_interested, ap.default_min_interested)::int as m, scs.letter_at is not null as letter,
           se.groups, se.teachers, se.pending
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
         case when x.outcome = 'falta_horario' then
                case when n < m then 'Tiene carta' else 'Llega al mínimo' end
                || ', pero la secretaría todavía no comparte el horario de: ' || pending
              when x.outcome = 'se_abre' then
                case when n < m then 'Tiene docente, horario y carta de los alumnos' else 'Tiene docente, horario y llega al mínimo' end
              when status = 'descartado' then 'Lo descartaste'
              when status is distinct from 'confirmado' or groups = 0 then 'No lo abriste: no tiene docente propuesto'
              when letter then 'Tiene carta, pero no queda ningún alumno'
              else 'No llega al mínimo y no tiene carta' end,
         letter
  from base
  cross join lateral (
    select case when status is distinct from 'confirmado' or groups = 0 or n < case when letter then 1 else m end then 'no_se_abre'
                when pending is not null then 'falta_horario' else 'se_abre' end as outcome
  ) x
  order by case x.outcome when 'falta_horario' then 0 when 'se_abre' then 1 else 2 end, n desc, name
$$;
revoke all on function public.summer_final_preview(uuid) from public, anon;
grant execute on function public.summer_final_preview(uuid) to authenticated;

-- ---------- Los dos cierres: con carta basta un alumno ----------
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('set_period_state', 4, $a$coalesce(scs.min_interested, v.default_min_interested)$a$,
     $b$case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, v.default_min_interested) end$b$),
    ('set_period_state', 1, $a$ Un curso que quede bajo su mínimo se cierra.'$a$,
     $b$ Un curso que quede bajo su mínimo se cierra, salvo que tenga carta. En un curso con carta tu lugar ya es fijo.'$b$),
    ('close_summer_payment_internal', 2, $a$coalesce(scs.min_interested, per.default_min_interested)$a$,
     $b$case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, per.default_min_interested) end$b$),
    -- Quien está en un curso con carta no sale aunque no haya llenado sus datos
    ('close_summer_payment_internal', 1, $a$and scs.course_id = se.course_id and scs.status = 'confirmado'
       and not exists$a$, $b$and scs.course_id = se.course_id and scs.status = 'confirmado' and scs.letter_at is null
       and not exists$b$),
    ('close_summer_payment_internal', 1, $a$así que ya no cuentas en tus cursos de verano.'$a$,
     $b$así que ya no cuentas en los cursos que no confirmaste.'$b$),
    ('close_summer_payment_internal', 1, $a$  perform public.notify(
    array(select sv.student_id from public.summer_surveys sv join public.summer_payment_data d$a$,
     $b$  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id
               and scs.status = 'confirmado' and scs.letter_at is not null
           where sv.period_id = p_period_id
             and not exists (select 1 from public.summer_payment_data d where d.survey_id = sv.id)),
    'sondeo', per.name || ': faltan tus datos para la orden de pago',
    'Tu curso se abre con carta, así que sigues en la lista aunque no llenaste tus datos. Comunícate con el tercio estudiantil para completarlos.', '/verano');
  perform public.notify(
    array(select sv.student_id from public.summer_surveys sv join public.summer_payment_data d$b$)
  ) t(f, veces, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> r.veces then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60);
    end if;
    nuevo := replace(def, r.antes, r.despues);
    execute nuevo;
  end loop;
end $do$;
