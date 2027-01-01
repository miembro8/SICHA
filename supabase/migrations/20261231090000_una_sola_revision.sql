-- Una sola revisión (Helfer, 1 ene): el formulario pide solo lo que SICHA no tiene y se une por el correo UNI. Ya no se compara
-- el nombre ni el código, ni hay correcciones. Quien genera las órdenes marca a todos en un Excel, con su motivo, y ese resultado
-- se guarda junto. Al cerrar sale quien no fue confirmado o no envió.

alter table public.summer_surveys add column payment_note text;
comment on column public.summer_surveys.payment_note is 'Verano: por qué no se confirmó su formulario de pago. Se le dice al cerrar';

-- p_rows: todos los que enviaron el formulario, [{ student_id, ok, note }]
create function public.save_summer_review(p_period_id uuid, p_rows jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare per public.academic_periods; v_new uuid[];
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or per.payment_form_opened_at is null or per.payment_closed_at is not null then
    raise exception 'El formulario no está en revisión';
  end if;
  if per.payment_closes_at > now() then raise exception 'El formulario todavía está abierto'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'La revisión está vacía'; end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean)
             where x.ok is null or not exists (select 1 from public.summer_surveys sv
                                               join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
                                               where sv.period_id = p_period_id and sv.student_id = x.student_id)) then
    raise exception 'La lista de alumnos cambió. Vuelve a cargar la página.';
  end if;

  update public.summer_surveys sv
     set payment_note = (select case when not x.ok then coalesce(left(nullif(trim(x.note), ''), 300), 'sin confirmar') end
                           from jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean, note text) where x.student_id = sv.student_id limit 1)
   where sv.period_id = p_period_id;
  -- Quien no está en la revisión, o dejó de estar confirmado, pierde la aprobación
  with antes as (
    update public.summer_selections se set consent_at = null from public.summer_surveys sv
     where sv.id = se.survey_id and sv.period_id = p_period_id and se.consent_at is not null and se.withdrawn_at is null
       and sv.student_id not in (select x.student_id from jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean) where x.ok)
    returning 1),
  ahora as (
    update public.summer_selections se set consent_at = now() from public.summer_surveys sv, public.summer_course_settings scs
     where sv.id = se.survey_id and sv.period_id = p_period_id and se.consent_at is null and se.withdrawn_at is null
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
       and sv.student_id in (select x.student_id from jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean) where x.ok)
    returning sv.student_id)
  select array_agg(distinct student_id) into v_new from ahora;
  perform public.notify(v_new, 'sondeo', per.name || ': ya estás confirmado',
    'Se revisó tu formulario y tu documento firmado. No tienes que hacer nada más.', '/verano');
end $$;
revoke execute on function public.save_summer_review(uuid, jsonb) from public, anon;
grant execute on function public.save_summer_review(uuid, jsonb) to authenticated;
drop function public.apply_summer_signatures(uuid, uuid[], uuid[]);
drop function public.approve_summer_signature(uuid, uuid, boolean);

create or replace function public.close_summer_payment_internal(p_period_id uuid) returns void
language plpgsql security definer set search_path to ''
as $$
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
  perform public.summer_close_below_min(p_period_id);

  -- Cada uno con su motivo: el que anotó quien revisó, o que no envió el formulario
  for r in select sv.payment_note as note, array_agg(sv.student_id) as ids from public.summer_surveys sv
            where sv.period_id = p_period_id and sv.student_id = any (v_out) group by 1 loop
    perform public.notify(r.ids, 'sondeo', per.name || ': saliste de la lista',
      case when r.note is null then 'No recibimos tu formulario a tiempo'
           else 'Tu formulario no fue confirmado. Motivo: ' || rtrim(r.note, '. ') end || '. Ya no cuentas en ese curso.', '/verano');
  end loop;
  -- Con carta el alumno es fijo aunque no haya enviado el formulario
  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null and se.consent_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id
               and scs.status = 'confirmado' and scs.letter_at is not null
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': falta tu formulario',
    'Tu curso se abre con carta, así que sigues en la lista, pero tu formulario falta o no fue confirmado. Comunícate con el tercio estudiantil.', '/verano');
  perform public.notify(
    array(select distinct sv.student_id from public.summer_surveys sv
          join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
          join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': tu precio ya es definitivo',
    'Cerró la confirmación final. Revisa cuánto pagarás por cada curso.', '/verano');
end $$;

-- Recordatorio a quienes todavía no envían, mientras el formulario está abierto
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('close_summer_payment', $a$  perform public.close_summer_payment_internal($a$,
     $b$  if per.payment_form_opened_at is not null and per.payment_closes_at > now() then raise exception 'El formulario todavía está abierto'; end if;
  perform public.close_summer_payment_internal($b$),
    ('notify_summer_form', $a$p_kind not in ('falta', 'corregir')$a$, $b$p_kind <> 'falta'$b$),
    ('notify_summer_form', $a$    raise exception 'El formulario no está en revisión';
  end if;
$a$, $b$    raise exception 'El formulario no está abierto';
  end if;
  if per.payment_closes_at <= now() then raise exception 'El plazo para enviar el formulario ya venció'; end if;
$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;
