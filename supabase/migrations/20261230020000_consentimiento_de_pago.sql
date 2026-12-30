-- Verano: sondeo 2 sin «sí o sí» ni «opcional», y consentimiento de pago antes de los datos (Helfer, 30 dic).
-- El alumno firma por WhatsApp, fuera de SICHA, que pagará el curso. El administrador marca a los confirmados
-- con la lista de Secretaría y recién ahí el alumno llena los datos de su orden de pago.
-- Al cerrar sale quien no esté confirmado o no llenó sus datos. Con carta el alumno sigue fijo y no necesita confirmación.

alter table public.summer_selections add column consent_at timestamptz;
comment on column public.summer_selections.consent_at is 'Cuándo el administrador marcó que firmó el consentimiento de pago de este curso. Nulo: falta.';

-- ---------- El alumno ----------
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

-- p_keep: cursos con los que sigue. p_data nulo: solo sigue o se retira; con datos: ya está confirmado en alguno
CREATE OR REPLACE FUNCTION public.submit_summer_payment(p_period_id uuid, p_keep uuid[], p_data jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  per      public.academic_periods;
  v_survey uuid;
  v_keep   uuid[] := coalesce(p_keep, '{}');
  v_doc    text := upper(regexp_replace(coalesce(p_data ->> 'document_number', ''), '[^0-9A-Za-z]', '', 'g'));
  v_phone  text := regexp_replace(regexp_replace(coalesce(p_data ->> 'phone', ''), '[^0-9]', '', 'g'), '^51(9[0-9]{8})$', '\1');
  v_txt    jsonb;
  v_fixed  text;
begin
  if public.my_role() is distinct from 'student' then raise exception 'Solo los estudiantes confirman sus cursos'; end if;
  -- Con bloqueo: el cierre espera a quien está guardando, y al revés
  select * into per from public.academic_periods where id = p_period_id for share;
  if per.type is distinct from 'verano' or per.state::text <> 'confirmacion_pago' or not per.is_active then
    raise exception 'La confirmación final no está abierta';
  end if;
  if per.payment_closed_at is not null or per.payment_closes_at is null or per.payment_closes_at <= now() then
    raise exception 'La confirmación final ya cerró: no se aceptan más cambios';
  end if;

  select id into v_survey from public.summer_surveys
   where period_id = p_period_id and student_id = auth.uid() for update;
  if v_survey is null or not exists (select 1 from public.my_payment_courses(p_period_id)) then
    raise exception 'No tienes cursos por confirmar';
  end if;
  if exists (select 1 from unnest(v_keep) k where k is null or k not in (select course_id from public.my_payment_courses(p_period_id))) then
    raise exception 'Ahora solo puedes seguir con tus cursos o retirarte, no agregar otros';
  end if;

  -- Con el consentimiento ya firmado el lugar es fijo: solo el administrador puede quitarle la confirmación
  select string_agg(public.pretty_course_name(m.course_name), ', ') into v_fixed
    from public.my_payment_courses(p_period_id) m
   where m.keeps and m.confirmed and not (m.course_id = any (v_keep));
  if v_fixed is not null then
    raise exception 'Ya firmaste el consentimiento de pago de %: no puedes retirarte. Si hay un error, comunícate con el tercio estudiantil.', v_fixed;
  end if;

  if cardinality(v_keep) = 0 then
    delete from public.summer_payment_data where survey_id = v_survey;
  elsif p_data is not null then
    if not exists (select 1 from public.my_payment_courses(p_period_id) m
                   where m.course_id = any (v_keep) and (m.confirmed or m.has_letter)) then
      raise exception 'Podrás llenar tus datos cuando el tercio estudiantil confirme tu consentimiento de pago';
    end if;
    -- Espacios de más fuera; vacío = null
    select jsonb_object_agg(key, nullif(trim(regexp_replace(value, '\s+', ' ', 'g')), '')) into v_txt
      from jsonb_each_text(coalesce(p_data, '{}'));
    if v_doc !~ '^([0-9]{8}|[0-9A-Z]{9,12})$' then
      raise exception 'Revisa tu documento: el DNI tiene 8 dígitos';
    end if;
    if v_phone !~ '^9[0-9]{8}$' then raise exception 'Revisa tu celular: son 9 dígitos y empieza con 9'; end if;
    if coalesce(length(v_txt ->> 'first_names'), 0) not between 2 and 80 then raise exception 'Escribe tus nombres'; end if;
    if coalesce(length(v_txt ->> 'paternal_surname'), 0) not between 2 and 60 then raise exception 'Escribe tu apellido paterno'; end if;
    if length(v_txt ->> 'maternal_surname') not between 2 and 60 then raise exception 'Revisa tu apellido materno'; end if;
    if coalesce(length(v_txt ->> 'address'), 0) not between 5 and 200 then raise exception 'Escribe tu dirección completa'; end if;
    if coalesce(v_txt ->> 'bank', '') not in ('BCP', 'Scotiabank') then raise exception 'Elige en qué banco pagarás: BCP o Scotiabank'; end if;

    insert into public.summer_payment_data as d
      (survey_id, document_number, first_names, paternal_surname, maternal_surname, address, phone, bank)
    values (v_survey, v_doc, v_txt ->> 'first_names', v_txt ->> 'paternal_surname', v_txt ->> 'maternal_surname',
            v_txt ->> 'address', v_phone, v_txt ->> 'bank')
    on conflict (survey_id) do update
      set document_number = excluded.document_number, first_names = excluded.first_names,
          paternal_surname = excluded.paternal_surname, maternal_surname = excluded.maternal_surname,
          address = excluded.address, phone = excluded.phone, bank = excluded.bank, updated_at = now();
  end if;

  update public.summer_selections se
     set withdrawn_at         = case when se.course_id = any (v_keep) then null else now() end,
         payment_withdrawn_at = case when se.course_id = any (v_keep) then null else now() end
   where se.survey_id = v_survey
     and se.course_id in (select m.course_id from public.my_payment_courses(p_period_id) m)
     and (se.withdrawn_at is null) is distinct from (se.course_id = any (v_keep));
  update public.summer_surveys set payment_confirmed_at = now(), updated_at = now() where id = v_survey;
end $function$;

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
    raise exception 'Los confirmados se marcan mientras la confirmación final está abierta';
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
    'Recibimos tu consentimiento de pago. Ahora llena tus datos para la orden de pago hasta el ' ||
      to_char(per.payment_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') || '; si no los llenas, sales de la lista.', '/verano');

  with quitados as (
    update public.summer_selections se set consent_at = null
      from public.summer_surveys sv
     where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = any (p_remove)
       and se.course_id = p_course_id and se.consent_at is not null
    returning sv.student_id)
  select array_agg(student_id) into v_ids from quitados;
  perform public.notify(v_ids, 'sondeo', v_name || ': falta tu consentimiento de pago',
    'El tercio estudiantil corrigió la lista y todavía no figuras como confirmado. Si ya lo firmaste, comunícate con ellos.', '/verano');
end $$;
revoke all on function public.set_summer_consents(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.set_summer_consents(uuid, uuid, uuid[], uuid[]) to authenticated;

-- ---------- Lista para el administrador ----------
-- answer: sigue | falta (confirmado o con carta, sin datos) | sin_confirmar | se_retiro |
--         sin_datos y no_respondio (salieron al cerrar: confirmados sin datos y no confirmados) | curso_cerrado
drop function public.summer_payment_list(uuid);
CREATE OR REPLACE FUNCTION public.summer_payment_list(p_period_id uuid)
 RETURNS TABLE(student_id uuid, student_name text, student_code text, email text, school text, course_id uuid, course_code text, course_name text, amount numeric, answer text, document_number text, first_names text, paternal_surname text, maternal_surname text, address text, phone text, bank text, confirmed boolean, has_letter boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.full_name, p.code, p.email, regexp_replace(s.name, '^Escuela Profesional de ', ''),
         c.id, c.code, c.name,
         case when se.withdrawn_at is null and scs.status = 'confirmado' then v.price_per_student end,
         case when scs.status <> 'confirmado' then 'curso_cerrado'
              when se.withdrawn_at is null and se.consent_at is null and scs.letter_at is null then 'sin_confirmar'
              when se.withdrawn_at is null and d.survey_id is not null then 'sigue'
              when se.withdrawn_at is null then 'falta'
              when se.payment_withdrawn_at is distinct from per.payment_closed_at then 'se_retiro'
              when se.consent_at is not null then 'sin_datos'
              else 'no_respondio' end,
         d.document_number, d.first_names, d.paternal_surname, d.maternal_surname, d.address, d.phone, d.bank,
         se.consent_at is not null, scs.letter_at is not null
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = sv.period_id and scs.course_id = se.course_id
       and (scs.status = 'confirmado' or scs.payment_dropped_at is not null)
  join public.academic_periods per on per.id = sv.period_id
  join public.courses c on c.id = se.course_id
  join public.profiles p on p.id = sv.student_id
  left join public.schools s on s.id = p.school_id
  left join public.v_summer_demand v on v.period_id = sv.period_id and v.course_id = se.course_id
  left join public.summer_payment_data d on d.survey_id = sv.id
  where sv.period_id = p_period_id and public.is_admin()
  order by c.name, d.paternal_surname, d.maternal_surname, d.first_names, p.full_name
$function$;
revoke all on function public.summer_payment_list(uuid) from public, anon;
grant execute on function public.summer_payment_list(uuid) to authenticated;

-- ---------- Cierre, avisos y sondeo 2 ----------
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    -- Sale quien no está confirmado o no llenó sus datos
    ('close_summer_payment_internal',
     $a$and not exists (select 1 from public.summer_payment_data d where d.survey_id = sv.id)
    returning$a$,
     $b$and (se.consent_at is null or not exists (select 1 from public.summer_payment_data d where d.survey_id = sv.id))
    returning$b$),
    ('close_summer_payment_internal',
     $a$'No llenaste tus datos para la orden de pago antes del cierre, así que ya no cuentas en los cursos que no confirmaste.'$a$,
     $b$'Antes del cierre faltó tu consentimiento de pago o tus datos para la orden de pago, así que ya no cuentas en ese curso.'$b$),
    ('set_period_state', $a$': confirma tus cursos y llena tus datos'$a$, $b$': firma tu consentimiento de pago'$b$),
    ('set_period_state',
     $a$'Decide si sigues o te retiras, y llena tus datos para la orden de pago. Tienes hasta el '$a$,
     $b$'Para seguir, firma el consentimiento de pago que recibirás por WhatsApp; si no, puedes retirarte. Cuando estés confirmado, llena aquí tus datos para la orden de pago. Tienes hasta el '$b$),
    ('set_period_state', $a$'; si no los llenas, sales de la lista. Un curso$a$, $b$'; si falta algo, sales de la lista. Un curso$b$),
    ('set_period_state', $a$En un curso con carta tu lugar ya es fijo.'$a$, $b$En un curso con carta tu lugar ya es fijo: solo llena tus datos.'$b$),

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
