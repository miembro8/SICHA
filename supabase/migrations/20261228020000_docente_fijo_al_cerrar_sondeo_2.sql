-- Verano (Helfer, 27 dic): al cerrar el sondeo 2 el docente queda fijo, igual que el horario.
-- Un curso que ya está abierto no cambia de docente ni de número de grupos; solo se puede descartar.
-- Abrir un curso que no estaba abierto sigue permitido hasta la confirmación final.

create or replace function public.open_summer_course(p_period_id uuid, p_course_id uuid, p_teachers jsonb, p_min integer DEFAULT NULL::integer, p_capacity integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_period public.academic_periods;
  v_cap    int;
  v_n      int;
  v_item   jsonb;
  v_i      int := 0;
  v_name   text;
  v_prev   text;
  v_new    boolean := false;
  v_fixed  text[];
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  select * into v_period from public.academic_periods where id = p_period_id;
  if v_period.type is distinct from 'verano' then raise exception 'Este periodo no es de verano'; end if;
  if public.summer_is_final(p_period_id) then raise exception 'Los cursos del verano ya son definitivos: ya no se abren ni cambian'; end if;
  if p_teachers is null or jsonb_typeof(p_teachers) <> 'array' then raise exception 'Elige el docente de cada grupo'; end if;
  v_n := jsonb_array_length(p_teachers);
  if v_n < 1 or v_n > 2 then raise exception 'Se proponen 1 o 2 docentes por curso'; end if;

  -- Cerrado el sondeo 2, un curso abierto conserva sus docentes (mínimo y tope sí se pueden guardar)
  if v_period.state::text in ('sondeo_2_cerrado', 'cursos_confirmados') then
    select array_agg(upper(teacher_name) order by code) into v_fixed from public.sections
     where period_id = p_period_id and course_id = p_course_id and is_open;
    if v_fixed is distinct from (select array_agg(upper(trim(t.x ->> 'teacher_name')) order by t.i)
                                   from jsonb_array_elements(p_teachers) with ordinality t(x, i))
       and v_fixed is not null then
      raise exception 'El sondeo 2 ya cerró: el docente y los grupos de un curso abierto ya no cambian. Si no se podrá dictar, descártalo.';
    end if;
  end if;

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
    select d.full_name into v_name from public.docentes d where upper(d.full_name) = upper(trim(v_item ->> 'teacher_name'));
    if v_name is null then raise exception 'Elige el docente del grupo %', v_i; end if;

    select teacher_name into v_prev from public.sections
     where period_id = p_period_id and course_id = p_course_id and code = chr(64 + v_i) and is_open;
    v_new := v_new or v_name is distinct from v_prev;

    insert into public.sections (period_id, course_id, code, teacher_name, capacity, is_open)
    values (p_period_id, p_course_id, chr(64 + v_i), v_name, v_cap, true)
    on conflict (period_id, course_id, code) do update
      set teacher_id = null, teacher_name = excluded.teacher_name,
          capacity = excluded.capacity, is_open = true;
  end loop;

  update public.sections set is_open = false
   where period_id = p_period_id and course_id = p_course_id and ascii(code) > 64 + v_n;

  -- Un docente que ya no dicta la sección deja de tenerla en su borrador
  delete from public.proposal_slots ps
   using public.schedule_proposals p, public.sections s
   where p.id = ps.proposal_id and s.id = ps.section_id and p.status = 'borrador'
     and s.period_id = p_period_id and s.course_id = p_course_id
     and (not s.is_open or s.teacher_name is distinct from p.teacher_name);

  if v_new then
    perform public.notify(public.secretary_ids(), 'sistema',
      'Curso abierto: ' || (select public.pretty_course_name(name) from public.courses where id = p_course_id),
      'Docente: ' || (select string_agg(distinct s.teacher_name, ' y ') from public.sections s
                       where s.period_id = p_period_id and s.course_id = p_course_id and s.is_open) || '. Ya puedes armar su horario.',
      '/secretaria/horarios');
  end if;
end $$;
