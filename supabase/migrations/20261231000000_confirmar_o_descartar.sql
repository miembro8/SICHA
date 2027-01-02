-- Verano, confirmación final en dos pasos (Helfer, 30 dic).
-- 1. El alumno confirma o descarta cada curso en SICHA, una sola vez. El admin cierra las decisiones: sale quien no
--    respondió y se cierran los cursos que quedaron bajo el mínimo.
-- 2. Solo quienes siguen llenan el formulario de Google (acceso restringido por correo). El admin aprueba cada firma y
--    cierra. Con carta el alumno sigue fijo en los dos pasos.
-- payment_closes_at es la fecha límite del paso en curso: primero para decidir y después para enviar el formulario.

alter table public.summer_surveys add column payment_decided_at timestamptz;
comment on column public.summer_surveys.payment_decided_at is 'Cuándo confirmó o descartó sus cursos en la confirmación final. No se cambia.';
alter table public.academic_periods
  add column payment_decisions_closed_at timestamptz,
  add column payment_form_opened_at timestamptz;
comment on column public.academic_periods.payment_decisions_closed_at is 'Cuándo el administrador cerró las decisiones de la confirmación final.';
comment on column public.academic_periods.payment_form_opened_at is 'Desde cuándo el alumno ve el enlace del formulario.';
comment on column public.academic_periods.payment_closes_at is 'Fecha límite del paso en curso de la confirmación final: para decidir y, después, para enviar el formulario. No cierra sola.';
comment on column public.summer_selections.consent_at is 'Cuándo el administrador aprobó la firma de su consentimiento de pago. Nulo: falta.';
comment on column public.summer_selections.payment_withdrawn_at is 'Igual a withdrawn_at si salió en la confirmación final: porque lo descartó, no decidió o no envió el formulario.';

-- ---------- En qué quedó un alumno con un curso ----------
-- descarto | no_decidio | no_respondio (salió al cerrar) | curso_cerrado | sigue (firma aprobada) | sin_decidir | confirmo | sin_confirmar
create function public.summer_payment_answer(se public.summer_selections, sv public.summer_surveys, ap public.academic_periods, p_is_open boolean)
returns text language sql immutable set search_path to ''
as $$
  select case when se.withdrawn_at = sv.payment_decided_at then 'descarto'
              when se.withdrawn_at = ap.payment_decisions_closed_at then 'no_decidio'
              when se.withdrawn_at is not null then 'no_respondio'
              when not p_is_open then 'curso_cerrado'
              when se.consent_at is not null then 'sigue'
              when ap.payment_decisions_closed_at is not null then 'sin_confirmar'
              when sv.payment_decided_at is not null then 'confirmo'
              else 'sin_decidir' end
$$;
revoke all on function public.summer_payment_answer(public.summer_selections, public.summer_surveys, public.academic_periods, boolean) from public, anon, authenticated;

drop function public.my_payment_courses(uuid);
create function public.my_payment_courses(p_period_id uuid)
returns table (course_id uuid, course_code text, course_name text, keeps boolean, answer text, has_letter boolean)
language sql stable security definer set search_path to ''
as $$
  select c.id, c.code, c.name, se.withdrawn_at is null and scs.status = 'confirmado',
         public.summer_payment_answer(se, sv, ap, scs.status = 'confirmado'), scs.letter_at is not null
  from public.academic_periods ap
  join public.summer_surveys sv on sv.period_id = ap.id and sv.student_id = auth.uid()
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = se.course_id
       and (scs.status = 'confirmado' or scs.payment_dropped_at is not null)
  join public.courses c on c.id = se.course_id
  where ap.id = p_period_id
  order by c.name
$$;
revoke all on function public.my_payment_courses(uuid) from public, anon;
grant execute on function public.my_payment_courses(uuid) to authenticated;

drop function public.summer_payment_list(uuid);
create function public.summer_payment_list(p_period_id uuid)
returns table (student_id uuid, student_name text, student_code text, email text, school text,
               course_id uuid, course_code text, course_name text, amount numeric, answer text, has_letter boolean, is_dropped boolean)
language sql stable security definer set search_path to ''
as $$
  select p.id, p.full_name, p.code, p.email, regexp_replace(s.name, '^Escuela Profesional de ', ''),
         c.id, c.code, c.name,
         case when se.withdrawn_at is null and scs.status = 'confirmado' then v.price_per_student end,
         public.summer_payment_answer(se, sv, ap, scs.status = 'confirmado'), scs.letter_at is not null, scs.status <> 'confirmado'
  from public.academic_periods ap
  join public.summer_surveys sv on sv.period_id = ap.id
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = se.course_id
       and (scs.status = 'confirmado' or scs.payment_dropped_at is not null)
  join public.courses c on c.id = se.course_id
  join public.profiles p on p.id = sv.student_id
  left join public.schools s on s.id = p.school_id
  left join public.v_summer_demand v on v.period_id = ap.id and v.course_id = se.course_id
  where ap.id = p_period_id and public.is_admin()
  order by c.name, p.full_name
$$;
revoke all on function public.summer_payment_list(uuid) from public, anon;
grant execute on function public.summer_payment_list(uuid) to authenticated;

-- ---------- Paso 1: el alumno confirma o descarta, una sola vez ----------
create function public.decide_summer_payment(p_period_id uuid, p_keep uuid[])
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per  public.academic_periods;
  sv   public.summer_surveys;
  v_keep uuid[] := coalesce(p_keep, '{}');
  v_name text;
  r    record;
begin
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes confirman sus cursos'; end if;
  -- Con bloqueo: el cierre de las decisiones espera, y al revés
  select * into per from public.academic_periods where id = p_period_id for share;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_decisions_closed_at is not null
     or per.payment_closes_at is null or per.payment_closes_at <= now() then
    raise exception 'El plazo para confirmar o descartar ya cerró';
  end if;
  select * into sv from public.summer_surveys where period_id = p_period_id and student_id = auth.uid() for update;
  if not found then raise exception 'No tienes cursos por confirmar'; end if;
  if sv.payment_decided_at is not null then raise exception 'Ya enviaste tu decisión y no se puede cambiar'; end if;

  if not exists (select 1 from public.summer_selections se
                 join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
                 where se.survey_id = sv.id and se.withdrawn_at is null)
     or exists (select 1 from unnest(v_keep) k
                where k is null or not exists (
                  select 1 from public.summer_selections se
                  join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
                  where se.survey_id = sv.id and se.course_id = k and se.withdrawn_at is null)) then
    raise exception 'Tus cursos cambiaron. Vuelve a cargar la página.';
  end if;
  select public.pretty_course_name(c.name) into v_name
    from public.summer_selections se
    join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado' and scs.letter_at is not null
    join public.courses c on c.id = se.course_id
   where se.survey_id = sv.id and se.withdrawn_at is null and se.course_id <> all (v_keep) limit 1;
  if v_name is not null then raise exception '% se abre con carta y tu lugar ya es fijo: no puedes descartarlo', v_name; end if;

  update public.summer_surveys set payment_decided_at = now(), updated_at = now() where id = sv.id;
  -- En orden: dos alumnos que descartan los mismos cursos a la vez no se bloquean entre sí
  for r in select se.id from public.summer_selections se
             join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
            where se.survey_id = sv.id and se.withdrawn_at is null and se.course_id <> all (v_keep)
            order by se.course_id loop
    update public.summer_selections set withdrawn_at = now(), payment_withdrawn_at = now() where id = r.id;
  end loop;
end $$;
revoke all on function public.decide_summer_payment(uuid, uuid[]) from public, anon;
grant execute on function public.decide_summer_payment(uuid, uuid[]) to authenticated;

-- ---------- Cursos que quedaron bajo su mínimo: se cierran en los dos cierres ----------
create function public.summer_close_below_min(p_period_id uuid)
returns void
language plpgsql security definer set search_path to ''
as $$
declare r record;
begin
  for r in
    select scs.course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
           case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, ap.default_min_interested) end as m
    from public.summer_course_settings scs
    join public.academic_periods ap on ap.id = scs.period_id
    join public.courses c on c.id = scs.course_id
    left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
    where scs.period_id = p_period_id and scs.status = 'confirmado'
      and coalesce(d.interested, 0) < case when scs.letter_at is not null then 1 else coalesce(scs.min_interested, ap.default_min_interested) end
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
end $$;
revoke all on function public.summer_close_below_min(uuid) from public, anon, authenticated;

create or replace function public.summer_final_price_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  -- Los dos cierres de la confirmación final sí cierran los cursos que quedaron bajo el mínimo
  if public.summer_is_final(new.period_id)
     and not exists (select 1 from public.academic_periods
                      where id = new.period_id and state::text = 'confirmacion_pago'
                        and (payment_closed_at = now() or payment_decisions_closed_at = now())) then
    raise exception 'Los cursos y precios del verano ya son definitivos: no se pueden cambiar';
  end if;
  return new;
end $$;

-- ---------- El admin cierra las decisiones ----------
create function public.close_summer_decisions(p_period_id uuid)
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per   public.academic_periods;
  v_out uuid[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_decisions_closed_at is not null then
    raise exception 'Las decisiones de los alumnos no están abiertas';
  end if;

  with fuera as (
    update public.summer_selections se set withdrawn_at = now(), payment_withdrawn_at = now()
      from public.summer_surveys sv, public.summer_course_settings scs
     where sv.id = se.survey_id and sv.period_id = p_period_id and se.withdrawn_at is null and sv.payment_decided_at is null
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado' and scs.letter_at is null
    returning sv.student_id)
  select array_agg(distinct student_id) into v_out from fuera;

  -- La fecha del formulario se pone aparte, antes de abrirlo
  update public.academic_periods set payment_decisions_closed_at = now(), payment_closes_at = null where id = p_period_id;
  perform public.summer_close_below_min(p_period_id);
  perform public.notify(v_out, 'sondeo', per.name || ': saliste de la lista',
    'No confirmaste ni descartaste a tiempo, así que ya no cuentas en ese curso.', '/verano');
end $$;
revoke all on function public.close_summer_decisions(uuid) from public, anon;
grant execute on function public.close_summer_decisions(uuid) to authenticated;

-- ---------- Paso 2: el formulario ----------
create function public.open_summer_form(p_period_id uuid)
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per   public.academic_periods;
  v_ids uuid[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_decisions_closed_at is null
     or per.payment_closed_at is not null then
    raise exception 'Primero cierra las decisiones de los alumnos';
  end if;
  if per.payment_form_opened_at is not null then raise exception 'El formulario ya está abierto'; end if;
  if per.payment_form_url is null then raise exception 'Antes pon el enlace del formulario de Google'; end if;
  if per.payment_closes_at is null or per.payment_closes_at <= now() then raise exception 'Antes pon hasta cuándo se envía el formulario'; end if;

  v_ids := array(select distinct sv.student_id from public.summer_surveys sv
                 join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
                 join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
                 where sv.period_id = p_period_id);
  if cardinality(v_ids) = 0 then raise exception 'No queda ningún alumno que tenga que llenarlo'; end if;
  update public.academic_periods set payment_form_opened_at = now() where id = p_period_id;
  perform public.notify(v_ids, 'sondeo', per.name || ': ya puedes llenar tu formulario',
    'Envía tus datos y tu consentimiento de pago firmado con tu correo UNI. El enlace está en «Ciclo de verano». Tienes hasta el ' ||
      to_char(per.payment_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') ||
      '; si no lo envías, sales de la lista. En un curso con carta tu lugar ya es fijo, pero igual envíalo.', '/verano');
end $$;
revoke all on function public.open_summer_form(uuid) from public, anon;
grant execute on function public.open_summer_form(uuid) to authenticated;

-- La firma es una sola por alumno y vale para todos los cursos que confirmó
drop function public.set_summer_consents(uuid, uuid, uuid[], uuid[]);
create function public.approve_summer_signature(p_period_id uuid, p_student_id uuid, p_approved boolean)
returns void
language plpgsql security definer set search_path to ''
as $$
declare per public.academic_periods;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for share;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_form_opened_at is null or per.payment_closed_at is not null then
    raise exception 'Las firmas se revisan con el formulario abierto y antes de cerrar la confirmación final';
  end if;
  update public.summer_selections se set consent_at = case when p_approved then now() end
    from public.summer_surveys sv, public.summer_course_settings scs
   where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = p_student_id and se.withdrawn_at is null
     and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
     and (se.consent_at is not null) is distinct from p_approved;
  if not found then raise exception 'La lista cambió. Vuelve a cargar la página.'; end if;
  if p_approved then
    perform public.notify(array[p_student_id], 'sondeo', per.name || ': ya estás confirmado',
      'Revisamos tu formulario y tu firma. No tienes que hacer nada más.', '/verano');
  else
    perform public.notify(array[p_student_id], 'sondeo', per.name || ': revisa tu formulario',
      'El tercio estudiantil retiró la aprobación de tu firma. Revisa que subiste el consentimiento correcto y comunícate con ellos.', '/verano');
  end if;
end $$;
revoke all on function public.approve_summer_signature(uuid, uuid, boolean) from public, anon;
grant execute on function public.approve_summer_signature(uuid, uuid, boolean) to authenticated;

-- ---------- Cierre definitivo ----------
create or replace function public.close_summer_payment(p_period_id uuid) returns void
language plpgsql security definer set search_path to ''
as $$
declare per public.academic_periods;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.state::text is distinct from 'confirmacion_pago' or per.payment_closed_at is not null then
    raise exception 'La confirmación final no está abierta';
  end if;
  if per.payment_decisions_closed_at is null then raise exception 'Primero cierra las decisiones de los alumnos'; end if;
  -- Sin formulario solo se cierra si ya no queda nadie que lo llene
  if per.payment_form_opened_at is null and exists (
       select 1 from public.summer_surveys sv
       join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
       join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
       where sv.period_id = p_period_id) then
    raise exception 'Primero abre el formulario a los alumnos';
  end if;
  perform public.close_summer_payment_internal(p_period_id);
end $$;

create or replace function public.close_summer_payment_internal(p_period_id uuid) returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per   public.academic_periods;
  v_out uuid[];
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
  perform public.summer_close_below_min(p_period_id);

  perform public.notify(v_out, 'sondeo', per.name || ': saliste de la lista',
    'Al cerrar la confirmación final no teníamos tu formulario con la firma aprobada, así que ya no cuentas en ese curso.', '/verano');
  -- Con carta el alumno es fijo aunque no haya enviado el formulario
  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null and se.consent_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id
               and scs.status = 'confirmado' and scs.letter_at is not null
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': falta tu formulario',
    'Tu curso se abre con carta, así que sigues en la lista, pero no tenemos tu formulario con la firma aprobada. Comunícate con el tercio estudiantil.', '/verano');
  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': tu precio ya es definitivo',
    'Cerró la confirmación final. Revisa cuánto pagarás por cada curso.', '/verano');
end $$;

-- ---------- Apertura de la etapa y avisos de Telegram ----------
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    -- El enlace se pide recién al abrir el formulario. Si se vuelve a entrar a la etapa, se decide de nuevo
    ('set_period_state',
     $a$      raise exception 'Antes pon la fecha de cierre de la confirmación final';
    end if;
    if v.payment_form_url is null then
      raise exception 'Antes pon el enlace del formulario de Google';
    end if;
$a$,
     $b$      raise exception 'Antes pon hasta cuándo pueden decidir los alumnos';
    end if;
    update public.academic_periods set payment_decisions_closed_at = null, payment_form_opened_at = null
     where id = p_period_id and (payment_decisions_closed_at is not null or payment_form_opened_at is not null);
    update public.summer_surveys set payment_decided_at = null where period_id = p_period_id and payment_decided_at is not null;
    update public.summer_selections se set consent_at = null from public.summer_surveys sv
     where sv.id = se.survey_id and sv.period_id = p_period_id and se.consent_at is not null;
$b$),
    ('set_period_state', $a$': envía el formulario de tus cursos'$a$, $b$': confirma o descarta tus cursos'$b$),
    ('set_period_state',
     $a$'Para seguir en tus cursos, envía el formulario con tus datos y tu consentimiento de pago firmado. Está en «Ciclo de verano». Tienes hasta el '$a$,
     $b$'Confirma o descarta cada curso en «Ciclo de verano»; después no podrás cambiarlo. Tienes hasta el '$b$),
    ('set_period_state',
     $a$'; si no lo envías, sales de la lista. Un curso que quede bajo su mínimo se cierra, salvo que tenga carta. En un curso con carta tu lugar ya es fijo, pero igual envía el formulario.'$a$,
     $b$'; si no respondes, sales de la lista. Un curso que quede bajo su mínimo se cierra, salvo que tenga carta. En un curso con carta tu lugar ya es fijo.'$b$),
    -- Al abrir el formulario sale el aviso de la etapa; mientras se prepara, ninguno
    ('telegram_periodo_cambio', $a$  if v_etapa then$a$,
     $b$  v_etapa := v_etapa or (new.state::text = 'confirmacion_pago' and old.payment_form_opened_at is null and new.payment_form_opened_at is not null);
  if new.state::text = 'confirmacion_pago' and new.payment_decisions_closed_at is not null and new.payment_form_opened_at is null then return null; end if;
  if v_etapa then$b$),
    ('telegram_minutero', $a$when 'confirmacion_pago' then payment_closes_at end as limite$a$,
     $b$when 'confirmacion_pago' then case when payment_decisions_closed_at is null or payment_form_opened_at is not null then payment_closes_at end end as limite$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;
