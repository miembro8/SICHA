-- Aceptar un aviso de «Mis datos» puede no cambiar nada (el alumno escribió lo mismo que SICHA ya tenía):
-- el mensaje sirve en los dos casos. Solo cambia ese texto.
create or replace function public.resolve_data_report(p_student_id uuid, p_accept boolean)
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
  perform public.notify(array[p.id], 'cuenta', case when p_accept then 'Tus datos ya están como los indicaste' else 'Revisamos tus datos y no se cambiaron' end,
    case when p_accept then 'Ya puedes verlos en «Mis datos».' else 'Si crees que hay un error, escríbele al tercio estudiantil.' end, '/mis-datos');
end $$;
