-- «Revisar mis datos»: el alumno ve por separado sus nombres, sus apellidos y su escuela, y avisa si algo está mal.
-- La base guarda el nombre completo; aquí quedan los tres campos ya revisados. Sin fila, la web los separa sola.

create table public.student_data_checks (
  student_id       uuid primary key references public.profiles(id) on delete cascade,
  first_names      text,
  paternal_surname text,
  maternal_surname text,
  checked_at       timestamptz,           -- el alumno dijo que están bien, o el administrador atendió su aviso
  report           jsonb,                 -- lo que el alumno dice que es correcto; null si no hay aviso pendiente
  reported_at      timestamptz
);
create index student_data_checks_pending on public.student_data_checks (reported_at) where report is not null;
alter table public.student_data_checks enable row level security;
revoke all on public.student_data_checks from public, anon, authenticated;     -- solo por las funciones de abajo
create trigger a_maintenance_guard before insert or update or delete on public.student_data_checks
  for each statement execute function public.maintenance_guard();

create function public.clean_person_name(p text) returns text language sql immutable set search_path = ''
as $$ select nullif(upper(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'))), '') $$;
revoke execute on function public.clean_person_name(text) from public, anon, authenticated;

create function public.my_data()
returns table (code text, email text, full_name text, school_id uuid, first_names text, paternal_surname text, maternal_surname text,
               checked_at timestamptz, report jsonb)
language sql stable security definer set search_path = ''
as $$
  select p.code, p.email, p.full_name, p.school_id, d.first_names, d.paternal_surname, d.maternal_surname, d.checked_at, d.report
  from public.profiles p left join public.student_data_checks d on d.student_id = p.id
  where p.id = auth.uid() and p.role = 'student'
$$;

-- «Sí, están bien»: solo vale si juntos forman el nombre que ya tiene SICHA. Cambiar algo es un aviso
create function public.confirm_my_data(p_first_names text, p_paternal text, p_maternal text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_full text;
begin
  select full_name into v_full from public.profiles where id = auth.uid() and role = 'student' and is_active;
  if not found then raise exception 'Solo los estudiantes revisan sus datos'; end if;
  if replace(public.clean_person_name(concat_ws(' ', p_first_names, p_paternal, p_maternal)), ' ', '')
     is distinct from replace(public.clean_person_name(v_full), ' ', '') then
    raise exception 'Tus datos cambiaron. Vuelve a cargar la página.';
  end if;
  insert into public.student_data_checks as d (student_id, first_names, paternal_surname, maternal_surname, checked_at)
  values (auth.uid(), public.clean_person_name(p_first_names), public.clean_person_name(p_paternal), public.clean_person_name(p_maternal), now())
  on conflict (student_id) do update set first_names = excluded.first_names, paternal_surname = excluded.paternal_surname,
    maternal_surname = excluded.maternal_surname, checked_at = now(), report = null, reported_at = null;
end $$;

create function public.report_my_data(p_first_names text, p_paternal text, p_maternal text, p_school_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.profiles; v_is_new boolean;
begin
  select * into v from public.profiles where id = auth.uid() and role = 'student' and is_active;
  if not found then raise exception 'Solo los estudiantes revisan sus datos'; end if;
  if public.clean_person_name(p_first_names) is null or public.clean_person_name(p_paternal) is null then
    raise exception 'Escribe tus nombres y tu apellido paterno';
  end if;
  if greatest(length(p_first_names), length(p_paternal), length(p_maternal)) > 60 or length(p_note) > 300 then
    raise exception 'El texto es demasiado largo';
  end if;
  if not exists (select 1 from public.schools where id = p_school_id) then raise exception 'Elige tu escuela'; end if;
  v_is_new := not exists (select 1 from public.student_data_checks where student_id = v.id and report is not null);
  insert into public.student_data_checks as d (student_id, report, reported_at)
  values (v.id, jsonb_build_object('first_names', public.clean_person_name(p_first_names), 'paternal_surname', public.clean_person_name(p_paternal),
            'maternal_surname', public.clean_person_name(p_maternal), 'school_id', p_school_id, 'note', nullif(btrim(p_note), '')), now())
  on conflict (student_id) do update set report = excluded.report, reported_at = now();
  if v_is_new then
    perform public.notify(array(select id from public.profiles where role = 'admin' and is_active), 'cuenta',
      'Un alumno avisó un error en sus datos', public.pretty_course_name(v.full_name) || ' (' || coalesce(v.code, 'sin código') || ')', '/admin/usuarios');
  end if;
end $$;

create function public.data_reports()
returns table (student_id uuid, code text, email text, full_name text, school_id uuid, first_names text, paternal_surname text,
               maternal_surname text, report jsonb, reported_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.code, p.email, p.full_name, p.school_id, d.first_names, d.paternal_surname, d.maternal_surname, d.report, d.reported_at
  from public.student_data_checks d join public.profiles p on p.id = d.student_id
  where d.report is not null and public.is_admin()
  order by d.reported_at
$$;

-- Los tres campos revisados de cada alumno, para la orden de pago
create function public.checked_names()
returns table (student_id uuid, first_names text, paternal_surname text, maternal_surname text)
language sql stable security definer set search_path = ''
as $$
  select student_id, first_names, paternal_surname, maternal_surname
  from public.student_data_checks where first_names is not null and public.is_admin()
$$;

-- Atender el aviso. p_accept: deja en SICHA lo que indicó el alumno; si no, todo queda como estaba.
create function public.resolve_data_report(p_student_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare p public.profiles; r jsonb; v_full text; v_school uuid;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  select report into r from public.student_data_checks where student_id = p_student_id for update;
  if r is null then raise exception 'Ese aviso ya se atendió'; end if;
  select * into p from public.profiles where id = p_student_id;
  if p_accept then
    v_full := concat_ws(' ', r ->> 'first_names', r ->> 'paternal_surname', r ->> 'maternal_surname');
    v_school := (r ->> 'school_id')::uuid;
    update public.profiles set full_name = v_full where id = p.id and full_name is distinct from v_full;
    update public.accesos set full_name = v_full where email = p.email and full_name is distinct from v_full;
    if v_school is distinct from p.school_id then
      update public.student_records set school_id = v_school where student_code = p.code;      -- actualiza también el perfil
      if not found then raise exception 'Ese alumno no tiene registro de créditos: su escuela no se puede cambiar desde aquí'; end if;
    end if;
    update public.student_data_checks set first_names = r ->> 'first_names', paternal_surname = r ->> 'paternal_surname',
      maternal_surname = r ->> 'maternal_surname', checked_at = now(), report = null, reported_at = null where student_id = p.id;
  else
    update public.student_data_checks set report = null, reported_at = null where student_id = p.id;
  end if;
  perform public.notify(array[p.id], 'cuenta', case when p_accept then 'Corregimos tus datos' else 'Revisamos tus datos y no se cambiaron' end,
    case when p_accept then 'Ya puedes verlos en «Mis datos».' else 'Si crees que hay un error, escríbele al tercio estudiantil.' end, '/mis-datos');
end $$;

revoke execute on function public.my_data(), public.confirm_my_data(text, text, text), public.report_my_data(text, text, text, uuid, text),
  public.data_reports(), public.checked_names(), public.resolve_data_report(uuid, boolean) from public, anon;
grant execute on function public.my_data(), public.confirm_my_data(text, text, text), public.report_my_data(text, text, text, uuid, text),
  public.data_reports(), public.checked_names(), public.resolve_data_report(uuid, boolean) to authenticated;
