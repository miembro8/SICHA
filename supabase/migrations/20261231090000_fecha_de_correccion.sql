-- El formulario se revisa en cuatro etapas (Helfer, 31 dic): enviar y corregir, con fecha; revisar firmas; cerrar.
-- Al cerrar las correcciones sale quien no envió el formulario o no lo corrigió: baja la demanda y se cierran los cursos
-- bajo su mínimo que no tienen carta. Lo cierra el administrador: SICHA solo sabe quién corrigió por el Excel de Google.

alter table public.academic_periods
  add column payment_corrections_close_at timestamptz,
  add column payment_corrections_closed_at timestamptz;
comment on column public.academic_periods.payment_corrections_close_at is 'Verano: última fecha para corregir el formulario de pago, o enviarlo si faltó. Después de payment_closes_at';
comment on column public.academic_periods.payment_corrections_closed_at is 'Verano: cuándo el administrador cerró las correcciones y salió quien no corrigió o no envió';

create function public.summer_corrections_date_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.payment_corrections_closed_at is not null then raise exception 'Las correcciones ya cerraron y no se abren otra vez'; end if;
  if new.payment_corrections_close_at is distinct from old.payment_corrections_close_at and new.payment_corrections_close_at <= now() then
    raise exception 'Esa fecha ya pasó. Elige una futura.';
  end if;
  if new.payment_form_opened_at is not null and new.payment_corrections_close_at is null then
    raise exception 'Los alumnos ya ven esa fecha: cámbiala, pero no la borres';
  end if;
  if new.payment_corrections_close_at <= new.payment_closes_at then
    raise exception 'La fecha para corregir tiene que ser después de la fecha para enviar el formulario';
  end if;
  return new;
end $$;
create trigger academic_periods_corrections_date_guard
  before update of payment_closes_at, payment_corrections_close_at on public.academic_periods
  for each row when (new.type = 'verano' and old.payment_decisions_closed_at is not null and new.payment_closed_at is null
    and (new.payment_corrections_close_at is distinct from old.payment_corrections_close_at or new.payment_closes_at is distinct from old.payment_closes_at))
  execute function public.summer_corrections_date_guard();

-- p_out: quienes no enviaron el formulario o no lo corrigieron. En un curso con carta el alumno es fijo y se queda
create function public.close_summer_corrections(p_period_id uuid, p_out uuid[])
returns void language plpgsql security definer set search_path = ''
as $$
declare per public.academic_periods; v_ask uuid[] := coalesce(p_out, '{}'); v_out uuid[];
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_form_opened_at is null or per.payment_closed_at is not null then
    raise exception 'El formulario no está en revisión';
  end if;
  if per.payment_corrections_closed_at is not null then raise exception 'Las correcciones ya cerraron'; end if;
  if per.payment_closes_at > now() then raise exception 'Los alumnos todavía pueden enviar el formulario'; end if;
  if cardinality(v_ask) > 0 and (per.payment_corrections_close_at is null or per.payment_corrections_close_at > now()) then
    raise exception 'Todavía no vence la fecha para corregir';
  end if;
  if exists (select 1 from unnest(v_ask) k
             where k is null or not exists (
               select 1 from public.summer_surveys sv
               join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
               where sv.period_id = p_period_id and sv.student_id = k)) then
    raise exception 'La lista de alumnos cambió. Vuelve a cargar la página.';
  end if;

  with fuera as (
    update public.summer_selections se set withdrawn_at = now(), payment_withdrawn_at = now()
      from public.summer_surveys sv, public.summer_course_settings scs
     where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = any (v_ask) and se.withdrawn_at is null
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado' and scs.letter_at is null
    returning sv.student_id)
  select array_agg(distinct student_id) into v_out from fuera;

  -- Va antes de cerrar cursos: summer_final_price_guard solo deja cambiarlos en este mismo cierre
  update public.academic_periods set payment_corrections_closed_at = now() where id = p_period_id;
  perform public.summer_close_below_min(p_period_id);
  perform public.notify(v_out, 'sondeo', per.name || ': saliste de la lista',
    'Venció el plazo y no recibimos tu formulario correcto, así que ya no cuentas en ese curso.', '/verano');
end $$;
revoke execute on function public.summer_corrections_date_guard(), public.close_summer_corrections(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.close_summer_corrections(uuid, uuid[]) to authenticated;

do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('summer_payment_answer', $a$              when se.withdrawn_at is not null then 'no_respondio'$a$,
     $b$              when se.withdrawn_at = ap.payment_corrections_closed_at then 'no_corrigio'
              when se.withdrawn_at is not null then 'no_respondio'$b$),
    ('summer_final_price_guard', $a$Los dos cierres$a$, $b$Los tres cierres$b$),
    ('summer_final_price_guard', $a$or payment_decisions_closed_at = now()$a$, $b$or payment_decisions_closed_at = now() or payment_corrections_closed_at = now()$b$),
    ('open_summer_form', $a$  v_ids := array($a$,
     $b$  if per.payment_corrections_close_at is null then raise exception 'Antes pon hasta cuándo se corrige el formulario'; end if;

  v_ids := array($b$),
    ('open_summer_form', $a$'; si no lo envías, sales de la lista. En$a$,
     $b$'. Si algo no coincide, podrás corregirlo hasta el ' || to_char(per.payment_corrections_close_at at time zone 'America/Lima', 'DD/MM HH24:MI') ||
      '; después sales de la lista. En$b$),
    ('approve_summer_signature', $a$per.payment_form_opened_at is null or$a$, $b$per.payment_corrections_closed_at is null or$b$),
    ('approve_summer_signature', $a$con el formulario abierto y antes$a$, $b$después de cerrar las correcciones y antes$b$),
    ('close_summer_payment', $a$  perform public.close_summer_payment_internal($a$,
     $b$  if per.payment_form_opened_at is not null and per.payment_corrections_closed_at is null then raise exception 'Primero cierra las correcciones'; end if;
  perform public.close_summer_payment_internal($b$),
    ('notify_summer_form', $a$    raise exception 'El formulario no está en revisión';
  end if;
$a$, $b$    raise exception 'El formulario no está en revisión';
  end if;
  if per.payment_corrections_closed_at is not null then raise exception 'Las correcciones ya cerraron'; end if;
  if per.payment_corrections_close_at is null then raise exception 'Antes pon hasta cuándo se corrige el formulario'; end if;
  if per.payment_corrections_close_at <= now() then raise exception 'La fecha para corregir ya venció'; end if;
$b$),
    ('notify_summer_form', $a$to_char(per.payment_closes_at at$a$, $b$to_char(case when v_open and p_kind = 'falta' then per.payment_closes_at else per.payment_corrections_close_at end at$b$),
    ('notify_summer_form', $a$case when v_open then 'Envíalo antes del ' || v_when || '. Si no lo envías, sales de la lista, salvo que tu curso se abra con carta.'
              else 'El plazo ya venció. Si todavía quieres llevar tus cursos, escríbele hoy mismo al tercio estudiantil.' end$a$,
     $b$case when v_open then 'Envíalo antes del ' else 'Es tu última oportunidad: envíalo antes del ' end || v_when
      || '. Si no lo envías, sales de la lista, salvo que tu curso se abra con carta.'$b$),
    ('notify_summer_form', $a$edita tu respuesta cuanto antes. Si no la corriges$a$, $b$edita tu respuesta antes del ' || v_when || '. Si no la corriges$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;
