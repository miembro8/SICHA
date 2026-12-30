-- Verano: sondeo 2 sin «sí o sí» ni «opcional», y confirmación con un formulario de Google (Helfer, 30 dic).
-- El alumno envía en un solo formulario, fuera de SICHA, sus datos para la orden de pago y su consentimiento firmado.
-- En SICHA solo ve el enlace: no se retira ni llena nada. El administrador marca a los confirmados y cierra a mano;
-- al cerrar sale quien no esté confirmado. Con carta el alumno sigue fijo.
-- El DNI, la dirección, el celular y el banco ya no se guardan aquí.

alter table public.summer_selections add column consent_at timestamptz;
comment on column public.summer_selections.consent_at is 'Cuándo el administrador lo marcó como confirmado: envió el formulario con su consentimiento de pago. Nulo: falta.';
comment on column public.summer_selections.payment_withdrawn_at is 'Igual a withdrawn_at si salió al cerrar la confirmación final.';

alter table public.academic_periods add column payment_form_url text
  check (payment_form_url ~ '^https://(forms\.gle|docs\.google\.com/forms)/[^[:space:]]+$');
comment on column public.academic_periods.payment_form_url is 'Formulario de Google con los datos para la orden de pago y el consentimiento firmado.';
comment on column public.academic_periods.payment_closes_at is 'Hasta cuándo el alumno envía el formulario. Vencido el plazo, la confirmación la cierra el administrador.';

-- ---------- El alumno ya no llena ni se retira en SICHA ----------
do $$
begin
  if exists (select 1 from public.summer_payment_data) then
    raise exception 'summer_payment_data tiene datos: descárgalos antes de quitar la tabla';
  end if;
end $$;
drop function public.submit_summer_payment(uuid, uuid[], jsonb);
drop function public.summer_payment_list(uuid);
drop table public.summer_payment_data;
alter table public.summer_surveys drop column payment_confirmed_at;

drop function public.my_payment_courses(uuid);
create function public.my_payment_courses(p_period_id uuid)
returns table (course_id uuid, course_code text, course_name text, keeps boolean, confirmed boolean, has_letter boolean)
language sql stable security definer set search_path to ''
as $$
  select c.id, c.code, c.name, se.withdrawn_at is null, se.consent_at is not null, scs.letter_at is not null
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = sv.period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
  join public.courses c on c.id = se.course_id
  where sv.period_id = p_period_id and sv.student_id = auth.uid()
  order by c.name
$$;
revoke all on function public.my_payment_courses(uuid) from public, anon;
grant execute on function public.my_payment_courses(uuid) to authenticated;

-- ---------- El administrador marca a los confirmados de un curso ----------
-- Solo cambia a los alumnos que recibe: así dos listas seguidas no se pisan
create function public.set_summer_consents(p_period_id uuid, p_course_id uuid, p_confirm uuid[], p_remove uuid[] default '{}')
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per    public.academic_periods;
  v_name text;
  v_all  uuid[] := coalesce(p_confirm, '{}') || coalesce(p_remove, '{}');
  v_ids  uuid[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  -- Con bloqueo: el cierre espera, y al revés
  select * into per from public.academic_periods where id = p_period_id for share;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_closed_at is not null then
    raise exception 'Los confirmados se marcan mientras no cierres la confirmación final';
  end if;
  if coalesce(p_confirm, '{}') && coalesce(p_remove, '{}') then raise exception 'Un alumno está marcado y desmarcado a la vez'; end if;
  if exists (select 1 from unnest(v_all) x
             where x is null or not exists (
               select 1 from public.summer_surveys sv
               join public.summer_selections se on se.survey_id = sv.id and se.course_id = p_course_id and se.withdrawn_at is null
               join public.summer_course_settings scs on scs.period_id = sv.period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
               where sv.period_id = p_period_id and sv.student_id = x)) then
    raise exception 'Un alumno ya no sigue en este curso. Vuelve a cargar la página.';
  end if;
  select public.pretty_course_name(name) into v_name from public.courses where id = p_course_id;

  with marcados as (
    update public.summer_selections se set consent_at = now()
      from public.summer_surveys sv
     where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = any (p_confirm)
       and se.course_id = p_course_id and se.withdrawn_at is null and se.consent_at is null
    returning sv.student_id)
  select array_agg(student_id) into v_ids from marcados;
  perform public.notify(v_ids, 'sondeo', v_name || ': ya estás confirmado',
    'Recibimos tu formulario con el consentimiento de pago firmado. No tienes que hacer nada más.', '/verano');

  with quitados as (
    update public.summer_selections se set consent_at = null
      from public.summer_surveys sv
     where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = any (p_remove)
       and se.course_id = p_course_id and se.consent_at is not null
    returning sv.student_id)
  select array_agg(student_id) into v_ids from quitados;
  perform public.notify(v_ids, 'sondeo', v_name || ': ya no figuras como confirmado',
    'El tercio estudiantil corrigió la lista. Revisa que hayas enviado el formulario; si ya lo hiciste, comunícate con ellos.', '/verano');
end $$;
revoke all on function public.set_summer_consents(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.set_summer_consents(uuid, uuid, uuid[], uuid[]) to authenticated;

-- ---------- Lista para el administrador: una fila por alumno y curso ----------
-- answer: sigue (confirmado) | sin_confirmar | no_respondio (salió al cerrar) | curso_cerrado
create function public.summer_payment_list(p_period_id uuid)
returns table (student_id uuid, student_name text, student_code text, email text, school text,
               course_id uuid, course_code text, course_name text, amount numeric, answer text, has_letter boolean)
language sql stable security definer set search_path to ''
as $$
  select p.id, p.full_name, p.code, p.email, regexp_replace(s.name, '^Escuela Profesional de ', ''),
         c.id, c.code, c.name,
         case when se.withdrawn_at is null and scs.status = 'confirmado' then v.price_per_student end,
         case when scs.status <> 'confirmado' then 'curso_cerrado'
              when se.withdrawn_at is not null then 'no_respondio'
              when se.consent_at is null then 'sin_confirmar'
              else 'sigue' end,
         scs.letter_at is not null
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = sv.period_id and scs.course_id = se.course_id
       and (scs.status = 'confirmado' or scs.payment_dropped_at is not null)
  join public.courses c on c.id = se.course_id
  join public.profiles p on p.id = sv.student_id
  left join public.schools s on s.id = p.school_id
  left join public.v_summer_demand v on v.period_id = sv.period_id and v.course_id = se.course_id
  where sv.period_id = p_period_id and public.is_admin()
  order by c.name, p.full_name
$$;
revoke all on function public.summer_payment_list(uuid) from public, anon;
grant execute on function public.summer_payment_list(uuid) to authenticated;

-- ---------- Cierre: salen los no confirmados, se cierran los cursos bajo el mínimo y el precio queda fijo ----------
CREATE OR REPLACE FUNCTION public.close_summer_payment_internal(p_period_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  per   public.academic_periods;
  v_out uuid[];
  r     record;
begin
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_closed_at is not null then return; end if;

  with fuera as (
    update public.summer_selections se set withdrawn_at = now(), payment_withdrawn_at = now()
      from public.summer_surveys sv, public.summer_course_settings scs
     where sv.id = se.survey_id and sv.period_id = p_period_id and se.withdrawn_at is null
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado' and scs.letter_at is null
       and se.consent_at is null
    returning sv.student_id)
  select array_agg(distinct student_id) into v_out from fuera;

  -- Va antes de cerrar cursos: summer_final_price_guard solo deja cambiarlos en este mismo cierre
  update public.academic_periods
     set payment_closed_at = now(), payment_closes_at = least(payment_closes_at, now())
   where id = p_period_id;

  for r in
    select scs.course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
           case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, per.default_min_interested) end as m
    from public.summer_course_settings scs
    join public.courses c on c.id = scs.course_id
    left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
    where scs.period_id = p_period_id and scs.status = 'confirmado'
      and coalesce(d.interested, 0) < case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, per.default_min_interested) end
  loop
    update public.summer_course_settings
       set status = 'descartado', sections_opened = null, payment_dropped_at = now(), updated_at = now(),
           note = format('Quedó bajo el mínimo en la confirmación final (%s de %s)', r.n, r.m)
     where period_id = p_period_id and course_id = r.course_id;
    update public.sections set is_open = false where period_id = p_period_id and course_id = r.course_id;
    perform public.notify(public.secretary_ids(), 'sondeo', r.name || ' se cerró',
      format('En la confirmación final quedaron %s de %s alumnos necesarios.', r.n, r.m), '/secretaria/horarios');
    perform public.notify(
      array(select sv.student_id from public.summer_selections se
            join public.summer_surveys sv on sv.id = se.survey_id
            where sv.period_id = p_period_id and se.course_id = r.course_id and se.withdrawn_at is null),
      'sondeo', r.name || ' se cerró',
      format('En la confirmación final quedaron %s de %s alumnos necesarios. No se te cobrará este curso.', r.n, r.m), '/verano');
  end loop;

  perform public.notify(v_out, 'sondeo', per.name || ': saliste de la lista',
    'Al cerrar la confirmación final no estabas confirmado, así que ya no cuentas en ese curso.', '/verano');
  -- Con carta el alumno es fijo aunque no haya enviado el formulario
  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null and se.consent_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id
               and scs.status = 'confirmado' and scs.letter_at is not null
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': falta tu formulario',
    'Tu curso se abre con carta, así que sigues en la lista, pero no recibimos tus datos ni tu consentimiento de pago. Comunícate con el tercio estudiantil.', '/verano');
  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': tu precio ya es definitivo',
    'Cerró la confirmación final. Revisa cuánto pagarás por cada curso.', '/verano');
end $function$;

-- ---------- Avisos, cierre por fecha y sondeo 2 ----------
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    -- Sin enlace el alumno no tendría cómo confirmar
    ('set_period_state',
     $a$      raise exception 'Antes pon la fecha de cierre de la confirmación final';
    end if;
$a$,
     $b$      raise exception 'Antes pon la fecha de cierre de la confirmación final';
    end if;
    if v.payment_form_url is null then
      raise exception 'Antes pon el enlace del formulario de Google';
    end if;
$b$),
    ('set_period_state', $a$': confirma tus cursos y llena tus datos'$a$, $b$': envía el formulario de tus cursos'$b$),
    ('set_period_state',
     $a$'Decide si sigues o te retiras, y llena tus datos para la orden de pago. Tienes hasta el '$a$,
     $b$'Para seguir en tus cursos, envía el formulario con tus datos y tu consentimiento de pago firmado. Está en «Ciclo de verano». Tienes hasta el '$b$),
    ('set_period_state', $a$'; si no los llenas, sales de la lista. Un curso$a$, $b$'; si no lo envías, sales de la lista. Un curso$b$),
    ('set_period_state', $a$En un curso con carta tu lugar ya es fijo.'$a$, $b$En un curso con carta tu lugar ya es fijo, pero igual envía el formulario.'$b$),
    -- Vencido el plazo la cierra el administrador, después de revisar las respuestas
    ('close_due_surveys',
     $a$  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active and state::text = 'confirmacion_pago'
       and payment_closed_at is null and payment_closes_at <= now()
     for update skip locked
  loop
    perform public.close_summer_payment_internal(v.id);
    n := n + 1;
  end loop;
$a$, ''),

    -- Sondeo 2 y plazo de cambio: lo lleva o no. Lo marcado en el sondeo 1 se conserva como dato
    ('submit_summer_round2',
     $a$    if coalesce(v_item ->> 'commitment', '') not in ('seguro', 'opcional') then
      raise exception 'Marca si llevarás % sí o sí o si es opcional', coalesce(v_name, 'cada curso');
    end if;

$a$, ''),
    ('submit_summer_round2',
     $a$    update public.summer_selections set commitment = v_item ->> 'commitment'
     where survey_id = v_survey and course_id = v_course
       and commitment is distinct from v_item ->> 'commitment';
$a$, ''),
    ('submit_summer_round2', $a$(survey_id, course_id, round, commitment, priority)
    values (v_survey, v_course, v_round, v_item ->> 'commitment',$a$,
     $b$(survey_id, course_id, round, priority)
    values (v_survey, v_course, v_round,$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;
