-- SICHA · Verano: un docente por sección, sugerido según quién dictó el curso (Helfer, 25 dic)
-- 1. summer_teacher_history: quién dictó cada curso en el último ciclo regular (v_schedule).
-- 2. open_summer_course: abre el curso con una sección por docente (A, B…). El docente puede no tener
--    cuenta todavía: la sección guarda su nombre y pasa a su cuenta al vincularlo en «Usuarios y roles».

create or replace function public.summer_teacher_history()
returns table (course_id uuid, period_code text, section_code text, teacher_id uuid, teacher_name text)
language sql stable security definer set search_path = ''
as $$
  with h as (
    -- uno por sección: el de teoría, si práctica y teoría las dictan docentes distintos
    select distinct on (v.section_id) v.course_id, v.period_code, v.section_code, v.teacher_id, v.teacher_name
    from public.v_schedule v
    where public.is_admin() and v.period_type = 'regular' and v.teacher_name is not null
    order by v.section_id, (v.category::text = 'Teoria') desc nulls last, v.day_of_week, v.start_time
  )
  select h.* from h
  where h.period_code = (select max(x.period_code) from h x where x.course_id = h.course_id)
  order by h.course_id, h.section_code
$$;

create or replace function public.open_summer_course(
  p_period_id uuid, p_course_id uuid, p_teachers jsonb,   -- uno por sección: {"teacher_id": …} o {"teacher_name": …}
  p_min int default null, p_capacity int default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_period public.academic_periods;
  v_cap    int;
  v_n      int;
  v_item   jsonb;
  v_i      int := 0;
  v_id     uuid;
  v_name   text;
  v_prev   uuid;
  v_new    uuid[] := '{}';
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if p_teachers is null or jsonb_typeof(p_teachers) <> 'array' then raise exception 'Elige el docente de cada sección'; end if;
  v_n := jsonb_array_length(p_teachers);
  if v_n < 1 or v_n > 10 then raise exception 'Número de secciones no válido'; end if;

  v_cap := coalesce(p_capacity,
                    (select section_capacity from public.summer_course_settings
                      where period_id = p_period_id and course_id = p_course_id),
                    v_period.default_section_capacity);

  insert into public.summer_course_settings (period_id, course_id, min_interested, section_capacity,
                                             status, sections_opened, updated_by)
  values (p_period_id, p_course_id, p_min, v_cap, 'confirmado', v_n, auth.uid())
  on conflict (period_id, course_id) do update
    set min_interested = coalesce(excluded.min_interested, public.summer_course_settings.min_interested),
        section_capacity = excluded.section_capacity,
        status = 'confirmado', sections_opened = excluded.sections_opened,
        updated_by = auth.uid(), updated_at = now();

  for v_item in select * from jsonb_array_elements(p_teachers) loop
    v_i := v_i + 1;
    v_id := nullif(v_item ->> 'teacher_id', '')::uuid;
    v_name := nullif(trim(v_item ->> 'teacher_name'), '');

    if v_id is null and v_name is not null then
      -- Docente del horario: si su nombre ya está vinculado, se usa su cuenta
      select s.teacher_id, s.teacher_name into v_id, v_name from public.sections s
       where upper(trim(s.teacher_name)) = upper(v_name)
       order by (s.teacher_id is null) limit 1;
      if not found then raise exception 'No se encontró al docente de la sección %', chr(64 + v_i); end if;
    end if;
    if v_id is null and v_name is null then raise exception 'Elige el docente de la sección %', chr(64 + v_i); end if;
    if v_id is not null then
      select full_name into v_name from public.profiles where id = v_id and is_active and role = 'teacher';
      if not found then raise exception 'El usuario elegido para la sección % no es docente', chr(64 + v_i); end if;
    end if;

    select teacher_id into v_prev from public.sections
     where period_id = p_period_id and course_id = p_course_id and code = chr(64 + v_i) and is_open;
    if v_id is not null and v_id is distinct from v_prev then v_new := v_new || v_id; end if;

    insert into public.sections (period_id, course_id, code, teacher_id, teacher_name, capacity, is_open)
    values (p_period_id, p_course_id, chr(64 + v_i), v_id, v_name, v_cap, true)
    on conflict (period_id, course_id, code) do update
      set teacher_id = excluded.teacher_id, teacher_name = excluded.teacher_name,
          capacity = excluded.capacity, is_open = true;
  end loop;

  update public.sections set is_open = false
   where period_id = p_period_id and course_id = p_course_id and ascii(code) > 64 + v_n;

  -- Un docente que ya no dicta la sección deja de tenerla en su borrador
  delete from public.proposal_slots ps
   using public.schedule_proposals p, public.sections s
   where p.id = ps.proposal_id and s.id = ps.section_id and p.status = 'borrador'
     and s.period_id = p_period_id and s.course_id = p_course_id
     and (not s.is_open or s.teacher_id is distinct from p.teacher_id);

  perform public.notify(v_new, 'sistema', 'Te asignaron un curso de verano',
    (select public.pretty_course_name(name) from public.courses where id = p_course_id)
      || ': arma su horario en «Mi propuesta».', '/docente/horario');
end $$;

revoke execute on function public.summer_teacher_history() from public, anon;
revoke execute on function public.open_summer_course(uuid, uuid, jsonb, int, int) from public, anon;
grant execute on function public.summer_teacher_history() to authenticated;
grant execute on function public.open_summer_course(uuid, uuid, jsonb, int, int) to authenticated;
