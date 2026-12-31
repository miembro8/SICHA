-- «Mis datos de orden»: revisadas las respuestas de Google, el administrador guarda DNI, dirección, celular y banco para que
-- cada alumno vea los suyos, sin editarlos. Solo los ven él y el administrador, y se borran al terminar el verano.
-- Son datos personales: no pasan por el historial de cambios.

create table public.summer_order_data (
  period_id       uuid not null references public.academic_periods(id) on delete cascade,
  student_id      uuid not null references public.profiles(id) on delete cascade,
  document_number text not null check (length(document_number) <= 20),
  address         text check (length(address) <= 200),
  phone           text check (length(phone) <= 20),
  bank            text check (length(bank) <= 40),
  saved_at        timestamptz not null default now(),
  primary key (period_id, student_id)
);
create index summer_order_data_student on public.summer_order_data (student_id);
alter table public.summer_order_data enable row level security;
revoke all on public.summer_order_data from public, anon, authenticated;       -- solo por las funciones de abajo
create trigger a_maintenance_guard before insert or update or delete on public.summer_order_data
  for each statement execute function public.maintenance_guard();

-- Reemplaza lo guardado por p_rows: [{student_id, document_number, address, phone, bank}]. Devuelve cuántos quedaron
create function public.save_summer_order_data(p_period_id uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare per public.academic_periods; v_changed uuid[]; v_total int;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if per.type is distinct from 'verano' or per.payment_form_opened_at is null then raise exception 'Primero abre el formulario a los alumnos'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'No hay datos que guardar'; end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) x(student_id uuid)
             where not exists (select 1 from public.summer_surveys sv
                               join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
                               where sv.period_id = p_period_id and sv.student_id = x.student_id)) then
    raise exception 'La lista de alumnos cambió. Vuelve a cargar la página.';
  end if;

  delete from public.summer_order_data where period_id = p_period_id
     and student_id not in (select x.student_id from jsonb_to_recordset(p_rows) x(student_id uuid));
  with puestos as (
    insert into public.summer_order_data as d (period_id, student_id, document_number, address, phone, bank)
    select p_period_id, x.student_id, x.document_number, x.address, x.phone, x.bank
    from jsonb_to_recordset(p_rows) x(student_id uuid, document_number text, address text, phone text, bank text)
    on conflict (period_id, student_id) do update
      set document_number = excluded.document_number, address = excluded.address, phone = excluded.phone, bank = excluded.bank, saved_at = now()
      where (d.document_number, d.address, d.phone, d.bank) is distinct from (excluded.document_number, excluded.address, excluded.phone, excluded.bank)
    returning d.student_id)
  select array_agg(student_id) into v_changed from puestos;
  perform public.notify(v_changed, 'sondeo', per.name || ': revisa tus datos de orden',
    'Ya puedes ver los datos con los que saldrá tu orden de pago. Si algo está mal, escríbele cuanto antes al tercio estudiantil.', '/verano');
  select count(*) into v_total from public.summer_order_data where period_id = p_period_id;
  return v_total;
end $$;

create function public.my_summer_order_data(p_period_id uuid)
returns table (document_number text, address text, phone text, bank text)
language sql stable security definer set search_path = ''
as $$ select document_number, address, phone, bank from public.summer_order_data where period_id = p_period_id and student_id = auth.uid() $$;

create function public.summer_order_data_list(p_period_id uuid)
returns table (student_id uuid, document_number text, address text, phone text, bank text)
language sql stable security definer set search_path = ''
as $$ select student_id, document_number, address, phone, bank from public.summer_order_data where period_id = p_period_id and public.is_admin() $$;

create function public.clear_summer_order_data(p_period_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  delete from public.summer_order_data where period_id = p_period_id;
end $$;

revoke execute on function public.save_summer_order_data(uuid, jsonb), public.my_summer_order_data(uuid),
  public.summer_order_data_list(uuid), public.clear_summer_order_data(uuid) from public, anon;
grant execute on function public.save_summer_order_data(uuid, jsonb), public.my_summer_order_data(uuid),
  public.summer_order_data_list(uuid), public.clear_summer_order_data(uuid) to authenticated;
