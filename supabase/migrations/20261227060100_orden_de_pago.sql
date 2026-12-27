-- Verano: último paso antes del horario guía (Helfer, 26 dic).
-- Los alumnos de los cursos que se abren solo pueden seguir o retirarse. Quien sigue llena los datos con los
-- que la facultad genera su orden de pago. Al cerrar el plazo, quien no los llenó sale, el curso que quedó bajo
-- su mínimo se cierra, y ya no hay cambios: el precio queda fijo.
--   cursos_confirmados → confirmacion_pago (abierta) → confirmacion_pago (cerrada) → horario_publicado

alter table public.academic_periods
  add column payment_closes_at timestamptz,
  add column payment_closed_at timestamptz;
comment on column public.academic_periods.payment_closes_at is 'Hasta cuándo el alumno confirma, llena sus datos o se retira.';
comment on column public.academic_periods.payment_closed_at is 'Cuándo se cerró la confirmación: desde ahí la lista y el precio son definitivos.';

alter table public.summer_surveys add column payment_confirmed_at timestamptz;
comment on column public.summer_surveys.payment_confirmed_at is 'Cuándo respondió la confirmación final (siguió o se retiró). Nulo: no respondió.';

-- Igual a withdrawn_at solo si se fue en esta etapa: puede volver mientras siga abierta
alter table public.summer_selections add column payment_withdrawn_at timestamptz;

alter table public.summer_course_settings add column payment_dropped_at timestamptz;
comment on column public.summer_course_settings.payment_dropped_at is 'Cuándo se cerró por quedar bajo el mínimo en la confirmación final. Nulo: no pasó.';

-- ---------- Datos para la orden de pago ----------
-- Una fila por alumno, aunque lleve dos cursos. Sin copia en audit_log: son datos personales.
create table public.summer_payment_data (
  survey_id        uuid primary key references public.summer_surveys (id) on delete cascade,
  document_number  text not null check (document_number ~ '^([0-9]{8}|[0-9A-Z]{9,12})$'),
  first_names      text not null check (length(first_names) between 2 and 80),
  paternal_surname text not null check (length(paternal_surname) between 2 and 60),
  maternal_surname text check (length(maternal_surname) between 2 and 60),
  address          text not null check (length(address) between 5 and 200),
  phone            text not null check (phone ~ '^9[0-9]{8}$'),
  bank             text not null check (bank in ('BCP', 'Scotiabank')),   -- dónde pagará
  updated_at       timestamptz not null default now()
);
comment on table public.summer_payment_data is 'Datos que el alumno llena para su orden de pago. Los ven solo él y el administrador; se guardan con submit_summer_payment.';
alter table public.summer_payment_data enable row level security;
revoke all on public.summer_payment_data from public, anon, authenticated;
grant select on public.summer_payment_data to authenticated;
create policy payment_data_read on public.summer_payment_data for select to authenticated
  using ((select public.is_admin()) or exists (
    select 1 from public.summer_surveys s where s.id = survey_id and s.student_id = (select auth.uid())));

-- ---------- El alumno: seguir (con sus datos) o retirarse ----------
-- Cursos con los que llegó a esta etapa: los que sigue llevando y los que dejó aquí mismo
create function public.my_payment_courses(p_period_id uuid)
returns table (course_id uuid, course_code text, course_name text, keeps boolean)
language sql stable security definer set search_path to ''
as $$
  select c.id, c.code, c.name, se.withdrawn_at is null
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = sv.period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
  join public.courses c on c.id = se.course_id
  where sv.period_id = p_period_id and sv.student_id = auth.uid()
  order by c.name
$$;
revoke all on function public.my_payment_courses(uuid) from public, anon;
grant execute on function public.my_payment_courses(uuid) to authenticated;

-- p_keep: cursos con los que sigue; vacío = se retira de todo y sus datos se borran
create function public.submit_summer_payment(p_period_id uuid, p_keep uuid[], p_data jsonb default null)
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  per      public.academic_periods;
  v_survey uuid;
  v_keep   uuid[] := coalesce(p_keep, '{}');
  v_doc    text := upper(regexp_replace(coalesce(p_data ->> 'document_number', ''), '[^0-9A-Za-z]', '', 'g'));
  v_phone  text := regexp_replace(regexp_replace(coalesce(p_data ->> 'phone', ''), '[^0-9]', '', 'g'), '^51(9[0-9]{8})$', '\1');
  v_txt    jsonb;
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

  if cardinality(v_keep) = 0 then
    delete from public.summer_payment_data where survey_id = v_survey;
  else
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
end $$;
revoke all on function public.submit_summer_payment(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.submit_summer_payment(uuid, uuid[], jsonb) to authenticated;

-- ---------- Cierre: salen quienes no llenaron sus datos, se cierran los cursos bajo el mínimo y el precio queda fijo ----------
create function public.close_summer_payment_internal(p_period_id uuid) returns void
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
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
       and not exists (select 1 from public.summer_payment_data d where d.survey_id = sv.id)
    returning sv.student_id)
  select array_agg(distinct student_id) into v_out from fuera;

  -- Va antes de cerrar cursos: summer_final_price_guard solo deja cambiarlos en este mismo cierre
  update public.academic_periods
     set payment_closed_at = now(), payment_closes_at = least(payment_closes_at, now())
   where id = p_period_id;

  for r in
    select scs.course_id, public.pretty_course_name(c.name) as name, coalesce(d.interested, 0) as n,
           coalesce(scs.min_interested, per.default_min_interested) as m
    from public.summer_course_settings scs
    join public.courses c on c.id = scs.course_id
    left join public.summer_demand_counts d on d.period_id = scs.period_id and d.course_id = scs.course_id
    where scs.period_id = p_period_id and scs.status = 'confirmado'
      and coalesce(d.interested, 0) < coalesce(scs.min_interested, per.default_min_interested)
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

  -- Quien se quedó sin cursos no necesita orden de pago: sus datos se borran
  delete from public.summer_payment_data d
   using public.summer_surveys sv
   where sv.id = d.survey_id and sv.period_id = p_period_id
     and not exists (select 1 from public.summer_selections se
                     join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
                     where se.survey_id = sv.id and se.withdrawn_at is null);

  perform public.notify(v_out, 'sondeo', per.name || ': saliste de la lista',
    'No llenaste tus datos para la orden de pago antes del cierre, así que ya no cuentas en tus cursos de verano.', '/verano');
  perform public.notify(
    array(select sv.student_id from public.summer_surveys sv join public.summer_payment_data d on d.survey_id = sv.id
           where sv.period_id = p_period_id),
    'sondeo', per.name || ': tu precio ya es definitivo',
    'Cerró la confirmación final. Revisa cuánto pagarás por cada curso.', '/verano');
end $$;
revoke all on function public.close_summer_payment_internal(uuid) from public, anon, authenticated;

create function public.close_summer_payment(p_period_id uuid) returns void
language plpgsql security definer set search_path to ''
as $$
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  if not exists (select 1 from public.academic_periods where id = p_period_id and state::text = 'confirmacion_pago' and payment_closed_at is null) then
    raise exception 'La confirmación final no está abierta';
  end if;
  perform public.close_summer_payment_internal(p_period_id);
end $$;
revoke all on function public.close_summer_payment(uuid) from public, anon;
grant execute on function public.close_summer_payment(uuid) to authenticated;

-- ---------- Lista para el administrador: una fila por alumno y curso ----------
create function public.summer_payment_list(p_period_id uuid)
returns table (student_id uuid, student_name text, student_code text, email text, school text,
               course_id uuid, course_code text, course_name text, amount numeric, answer text,
               document_number text, first_names text, paternal_surname text, maternal_surname text, address text, phone text, bank text)
language sql stable security definer set search_path to ''
as $$
  select p.id, p.full_name, p.code, p.email, regexp_replace(s.name, '^Escuela Profesional de ', ''),
         c.id, c.code, c.name,
         case when se.withdrawn_at is null and scs.status = 'confirmado' then v.price_per_student end,
         case when scs.status <> 'confirmado' then 'curso_cerrado'
              when se.withdrawn_at is null and d.survey_id is not null then 'sigue'
              when se.withdrawn_at is null then 'falta'
              when sv.payment_confirmed_at is null then 'no_respondio'
              else 'se_retiro' end,
         d.document_number, d.first_names, d.paternal_surname, d.maternal_surname, d.address, d.phone, d.bank
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and (se.withdrawn_at is null or se.withdrawn_at = se.payment_withdrawn_at)
  join public.summer_course_settings scs on scs.period_id = sv.period_id and scs.course_id = se.course_id
       and (scs.status = 'confirmado' or scs.payment_dropped_at is not null)
  join public.courses c on c.id = se.course_id
  join public.profiles p on p.id = sv.student_id
  left join public.schools s on s.id = p.school_id
  left join public.v_summer_demand v on v.period_id = sv.period_id and v.course_id = se.course_id
  left join public.summer_payment_data d on d.survey_id = sv.id
  where sv.period_id = p_period_id and public.is_admin()
  order by c.name, d.paternal_surname, d.maternal_surname, d.first_names, p.full_name
$$;
revoke all on function public.summer_payment_list(uuid) from public, anon;
grant execute on function public.summer_payment_list(uuid) to authenticated;

-- ---------- Desde esta etapa los cursos, horarios y precios ya no cambian ----------
create or replace function public.summer_is_final(p_period_id uuid) returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.academic_periods
                  where id = p_period_id and type = 'verano'
                    and state::text in ('confirmacion_pago', 'horario_publicado', 'cerrado'))
$$;

create or replace function public.summer_final_proposal_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  if public.summer_is_final(new.period_id) then
    raise exception 'Los horarios del verano ya son definitivos: no se pueden cambiar ni devolver';
  end if;
  return new;
end $$;
create or replace function public.summer_final_price_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  -- El propio cierre de la confirmación final sí cierra los cursos que quedaron bajo el mínimo
  if public.summer_is_final(new.period_id)
     and not exists (select 1 from public.academic_periods
                      where id = new.period_id and state::text = 'confirmacion_pago' and payment_closed_at = now()) then
    raise exception 'Los cursos y precios del verano ya son definitivos: no se pueden cambiar';
  end if;
  return new;
end $$;
create or replace function public.summer_final_hour_cost_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  raise exception 'El costo de la hora ya es definitivo: no se puede cambiar';
end $$;
drop trigger academic_periods_summer_hour_cost_guard on public.academic_periods;
create trigger academic_periods_summer_hour_cost_guard
  before update of hour_cost on public.academic_periods
  for each row
  when (old.type = 'verano' and old.state in ('confirmacion_pago', 'horario_publicado', 'cerrado')
        and old.hour_cost is distinct from new.hour_cost)
  execute function public.summer_final_hour_cost_guard();

-- Cerrada la confirmación, su fecha no se mueve y solo queda publicar
create function public.summer_payment_date_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  raise exception 'La confirmación final ya cerró y es definitiva';
end $$;
revoke all on function public.summer_payment_date_guard() from public, anon, authenticated;
create trigger academic_periods_payment_date_guard
  before update of payment_closes_at, payment_closed_at, state on public.academic_periods
  for each row
  when (old.payment_closed_at is not null
        and (old.payment_closes_at is distinct from new.payment_closes_at
             or old.payment_closed_at is distinct from new.payment_closed_at
             or new.state not in ('confirmacion_pago', 'horario_publicado', 'cerrado')))
  execute function public.summer_payment_date_guard();

-- ---------- Etapas, publicación, cierre por fecha y Telegram ----------
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('open_summer_course', $a$'El horario guía ya se publicó y es definitivo: ya no se abren ni cambian cursos'$a$,
                           $b$'Los cursos del verano ya son definitivos: ya no se abren ni cambian'$b$),
    ('decide_summer_course', $a$'El horario guía ya se publicó y es definitivo: ya no se abren ni cambian cursos'$a$,
                             $b$'Los cursos del verano ya son definitivos: ya no se abren ni cambian'$b$),

    -- Abrir la confirmación final: todo lo que el alumno acepta tiene que estar listo
    ('set_period_state',
     $a$  update public.academic_periods set state = p_state where id = p_period_id returning * into v;
$a$,
     $b$  if p_state::text = 'confirmacion_pago' and prev is distinct from 'confirmacion_pago' then
    if v.type <> 'verano' or prev <> 'cursos_confirmados' then
      raise exception 'La confirmación final se abre después de la decisión final de cursos';
    end if;
    if v.change_closes_at > now() then
      raise exception 'El plazo para cambiar de curso sigue abierto hasta el %. Espera a que cierre o ciérralo antes.',
        to_char(v.change_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI');
    end if;
    select string_agg(format('%s (%s)', courses, coalesce(teacher_name, 'sin docente')), '; ') into missing
      from public.period_pending_teachers(p_period_id);
    if missing is not null then raise exception 'Falta el horario final de %', missing; end if;
    select string_agg(public.pretty_course_name(course_name), ', ') into missing
      from public.v_summer_demand where period_id = p_period_id and course_status = 'confirmado' and price_total is null;
    if missing is not null then raise exception 'Falta el precio de %', missing; end if;
    if v.payment_closes_at is null or v.payment_closes_at <= now() then
      raise exception 'Antes pon la fecha de cierre de la confirmación final';
    end if;
  end if;

  update public.academic_periods set state = p_state where id = p_period_id returning * into v;
$b$),
    ('set_period_state',
     $a$  elsif v.type = 'verano' and p_state::text = 'cursos_en_evaluacion' then$a$,
     $b$  elsif p_state::text = 'confirmacion_pago' then
    perform public.notify(
      array(select distinct sv.student_id from public.summer_surveys sv
            join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
            join public.summer_course_settings scs on scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
            where sv.period_id = p_period_id),
      'sondeo', v.name || ': confirma tus cursos y llena tus datos',
      'Decide si sigues o te retiras, y llena tus datos para la orden de pago. Tienes hasta el ' ||
        to_char(v.payment_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') || '; si no los llenas, sales de la lista. Un curso que quede bajo su mínimo se cierra.', '/verano');
  elsif v.type = 'verano' and p_state::text = 'cursos_en_evaluacion' then$b$),

    ('publish_schedule',
     $a$    if per.state::text <> 'cursos_confirmados' then
      raise exception 'El horario guía se publica después de la decisión final de cursos';
    end if;
    if per.change_closes_at > now() then
      raise exception 'El plazo para cambiar de curso sigue abierto hasta el %. Espera a que cierre o ciérralo antes de publicar.',
        to_char(per.change_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI');
    end if;$a$,
     $b$    if per.state::text <> 'confirmacion_pago' then
      raise exception 'El horario guía se publica después de la confirmación final de los alumnos';
    end if;
    if per.payment_closed_at is null then
      raise exception 'La confirmación final sigue abierta. Espera a que cierre o ciérrala antes de publicar.';
    end if;$b$),

    ('close_due_surveys',
     $a$  return n;$a$,
     $b$  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active and state::text = 'confirmacion_pago'
       and payment_closed_at is null and payment_closes_at <= now()
     for update skip locked
  loop
    perform public.close_summer_payment_internal(v.id);
    n := n + 1;
  end loop;
  return n;$b$),

    ('summer_change_answers', $a$('cursos_confirmados', 'horario_publicado')$a$,
                              $b$('cursos_confirmados', 'confirmacion_pago', 'horario_publicado')$b$),

    ('telegram_periodo_cambio',
     $a$'confirmacion_final', 'cursos_confirmados', 'horario_publicado')
      --$a$,
     $b$'confirmacion_final', 'cursos_confirmados', 'confirmacion_pago', 'horario_publicado')
      --$b$),
    ('telegram_periodo_cambio', $a$then old.change_closes_at end$a$,
     $b$then old.change_closes_at
                  when new.state::text = 'confirmacion_pago' then old.payment_closes_at end$b$),
    ('telegram_periodo_cambio', $a$then new.change_closes_at end$a$,
     $b$then new.change_closes_at
                  when new.state::text = 'confirmacion_pago' then new.payment_closes_at end$b$),
    ('telegram_minutero', $a$then confirmation_closes_at end as limite$a$,
     $b$then confirmation_closes_at
                                      when 'confirmacion_pago' then payment_closes_at end as limite$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60); end if;
    execute nuevo;
  end loop;
end $do$;
