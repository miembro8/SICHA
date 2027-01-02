-- Las respuestas de Google se suben una sola vez, al vencer el formulario, y quedan en SICHA con el enlace del consentimiento
-- (Helfer, 1 ene). Desde ahí el alumno ve sus datos y los errores se corrigen alumno por alumno. La revisión se puede subir por
-- partes: primero todos y después solo los observados.

alter table public.summer_order_data
  add column consent_url      text check (length(consent_url) <= 500 and consent_url ~ '^https://[^[:space:]]+$'),
  add column corrected_at     timestamptz,
  add column consent_fixed_at timestamptz;
comment on column public.summer_order_data.consent_url is 'Enlace de Drive al consentimiento firmado. Solo lo ve el administrador';

-- p_rows: [{student_id, document_number, address, phone, bank, consent_url}]. Una sola vez. Devuelve cuántos quedaron
create or replace function public.save_summer_order_data(p_period_id uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare per public.academic_periods; v_ids uuid[];
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.payment_form_opened_at is null then raise exception 'Primero abre el formulario a los alumnos'; end if;
  if per.payment_closes_at > now() then raise exception 'El formulario todavía está abierto: sube las respuestas cuando cierre'; end if;
  if exists (select 1 from public.summer_order_data where period_id = p_period_id) then
    raise exception 'Las respuestas ya están guardadas. Si un dato está mal, corrígelo en la lista de alumnos.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'No hay datos que guardar'; end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) x(student_id uuid)
             where not exists (select 1 from public.summer_surveys sv
                               join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
                               where sv.period_id = p_period_id and sv.student_id = x.student_id)) then
    raise exception 'La lista de alumnos cambió. Vuelve a cargar la página.';
  end if;

  with puestos as (
    insert into public.summer_order_data (period_id, student_id, document_number, address, phone, bank, consent_url)
    select p_period_id, x.student_id, x.document_number, x.address, x.phone, x.bank, x.consent_url
    from jsonb_to_recordset(p_rows) x(student_id uuid, document_number text, address text, phone text, bank text, consent_url text)
    returning student_id)
  select array_agg(student_id) into v_ids from puestos;
  perform public.notify(v_ids, 'sondeo', per.name || ': revisa tus datos de orden',
    'Ya puedes ver los datos con los que saldrá tu orden de pago. Si algo está mal, escríbele cuanto antes al tercio estudiantil.', '/verano');
  return cardinality(v_ids);
end $$;

-- Corrige a un alumno. Solo se comprueba lo que cambia: lo demás queda como lo escribió en el formulario
create function public.correct_summer_order_data(p_period_id uuid, p_student_id uuid, p_document_number text, p_address text,
  p_phone text, p_bank text, p_consent_url text)
returns void language plpgsql security definer set search_path = ''
as $$
declare d public.summer_order_data; v_data boolean; v_link boolean; v_name text;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  p_document_number := upper(trim(p_document_number)); p_address := nullif(trim(p_address), ''); p_phone := trim(p_phone);
  p_bank := nullif(trim(p_bank), ''); p_consent_url := nullif(trim(p_consent_url), '');
  select * into d from public.summer_order_data where period_id = p_period_id and student_id = p_student_id for update;
  if not found then raise exception 'Ese alumno no tiene datos guardados'; end if;
  if p_document_number is distinct from d.document_number and coalesce(p_document_number !~ '^([0-9]{8}|[0-9A-Z]{9,12})$', true) then raise exception 'El DNI tiene 8 números'; end if;
  if p_address is distinct from d.address and (p_address is null or length(p_address) > 200) then raise exception 'Escribe la dirección, de hasta 200 letras'; end if;
  if p_phone is distinct from d.phone and coalesce(p_phone !~ '^9[0-9]{8}$', true) then raise exception 'El celular tiene 9 números y empieza con 9'; end if;
  if p_bank is distinct from d.bank and coalesce(p_bank not in ('BCP', 'Scotiabank'), true) then raise exception 'El banco es BCP o Scotiabank'; end if;
  if p_consent_url is distinct from d.consent_url and coalesce(p_consent_url !~ '^https://[^[:space:]]+$' or length(p_consent_url) > 500, true) then
    raise exception 'El enlace del consentimiento tiene que empezar con https://';
  end if;

  v_data := (p_document_number, p_address, p_phone, p_bank) is distinct from (d.document_number, d.address, d.phone, d.bank);
  v_link := p_consent_url is distinct from d.consent_url;
  if not v_data and not v_link then return; end if;
  update public.summer_order_data
     set document_number = p_document_number, address = p_address, phone = p_phone, bank = p_bank, consent_url = p_consent_url,
         corrected_at = case when v_data then now() else corrected_at end,
         consent_fixed_at = case when v_link then now() else consent_fixed_at end
   where period_id = p_period_id and student_id = p_student_id;
  if v_data then
    select name into v_name from public.academic_periods where id = p_period_id;
    perform public.notify(array[p_student_id], 'sondeo', v_name || ': corregimos tus datos de orden',
      'Revisa que ahora estén bien en «Mis datos de orden».', '/verano');
  end if;
end $$;

-- Lo que solo ve el administrador: enlace, correcciones y observación de la última revisión
create function public.summer_order_review_list(p_period_id uuid)
returns table (student_id uuid, consent_url text, corrected_at timestamptz, consent_fixed_at timestamptz, note text)
language sql stable security definer set search_path = ''
as $$
  select d.student_id, d.consent_url, d.corrected_at, d.consent_fixed_at, sv.payment_note
    from public.summer_order_data d
    left join public.summer_surveys sv on sv.period_id = d.period_id and sv.student_id = d.student_id
   where d.period_id = p_period_id and public.is_admin()
$$;

-- p_rows: los alumnos de ese Excel, [{ student_id, ok, note }]. Quien no viene en él queda como estaba
create or replace function public.save_summer_review(p_period_id uuid, p_rows jsonb)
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
     set payment_note = case when not x.ok then coalesce(left(nullif(trim(x.note), ''), 300), 'sin confirmar') end
    from jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean, note text)
   where sv.period_id = p_period_id and sv.student_id = x.student_id;
  update public.summer_selections se set consent_at = null
    from public.summer_surveys sv, jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean)
   where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = x.student_id and not x.ok
     and se.consent_at is not null and se.withdrawn_at is null;
  with ahora as (
    update public.summer_selections se set consent_at = now()
      from public.summer_surveys sv, public.summer_course_settings scs, jsonb_to_recordset(p_rows) x(student_id uuid, ok boolean)
     where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = x.student_id and x.ok
       and se.consent_at is null and se.withdrawn_at is null
       and scs.period_id = p_period_id and scs.course_id = se.course_id and scs.status = 'confirmado'
    returning sv.student_id)
  select array_agg(distinct student_id) into v_new from ahora;
  perform public.notify(v_new, 'sondeo', per.name || ': ya estás confirmado',
    'Se revisó tu formulario y tu documento firmado. No tienes que hacer nada más.', '/verano');
end $$;

-- WhatsApp para corregir datos. Va en la base y no en el código, que es público: lo ven solo quienes tienen datos guardados
create table public.summer_contact (
  id    boolean primary key default true check (id),
  phone text check (phone ~ '^9[0-9]{8}$')
);
alter table public.summer_contact enable row level security;
revoke all on public.summer_contact from public, anon, authenticated;
create trigger a_maintenance_guard before insert or update or delete on public.summer_contact
  for each statement execute function public.maintenance_guard();

create function public.my_summer_contact()
returns text language sql stable security definer set search_path = ''
as $$
  select phone from public.summer_contact
   where public.is_admin() or exists (select 1 from public.summer_order_data where student_id = auth.uid())
$$;
create function public.set_summer_contact(p_phone text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  p_phone := nullif(trim(p_phone), '');
  if p_phone !~ '^9[0-9]{8}$' then raise exception 'El celular tiene 9 números y empieza con 9'; end if;
  insert into public.summer_contact (phone) values (p_phone) on conflict (id) do update set phone = excluded.phone;
end $$;

revoke execute on function public.correct_summer_order_data(uuid, uuid, text, text, text, text, text), public.summer_order_review_list(uuid),
  public.my_summer_contact(), public.set_summer_contact(text) from public, anon;
grant execute on function public.correct_summer_order_data(uuid, uuid, text, text, text, text, text), public.summer_order_review_list(uuid),
  public.my_summer_contact(), public.set_summer_contact(text) to authenticated;
