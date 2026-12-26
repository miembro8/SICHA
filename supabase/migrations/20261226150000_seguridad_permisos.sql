-- SICHA · Cerrar los huecos de permisos hallados en la revisión del 26 dic
-- 1) Funciones que dejaban pasar a quien no tiene rol (sin sesión o con la cuenta desactivada):
--    en SQL, «null <> 'admin'» no es verdadero ni falso, así que el rechazo no se ejecutaba.
-- 2) Un docente podía poner en su propuesta una sección de otro docente y, al enviarla, cambiarle el horario.
-- 3) Permisos de más en tablas y funciones: cada rol se queda solo con lo que la web usa.

-- ---------- 1 y 2: funciones ----------
-- Se cambia solo la línea del control; si el texto esperado no está, la migración se detiene.
create function public._cambiar_funcion(p_funcion text, p_antes text, p_despues text)
returns void language plpgsql set search_path = ''
as $$
declare
  v_oid oid;
  v_def text;
begin
  select p.oid into strict v_oid from pg_catalog.pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = p_funcion;
  v_def := pg_catalog.pg_get_functiondef(v_oid);
  if (length(v_def) - length(replace(v_def, p_antes, ''))) <> length(p_antes) then
    raise exception 'En % no está, o está repetido, el texto esperado: %', p_funcion, p_antes;
  end if;
  execute replace(v_def, p_antes, p_despues);
end $$;

select public._cambiar_funcion('resolve_change_group',
  $a$if not (public.my_role() = 'admin' or v_sec.teacher_id = auth.uid()) then$a$,
  $b$if public.my_role() is null
     or (public.my_role() <> 'admin' and v_sec.teacher_id is distinct from auth.uid()) then$b$);

select public._cambiar_funcion('submit_change_request',
  $a$if public.my_role() <> 'student' then$a$,
  $b$if public.my_role() is distinct from 'student' then$b$);

select public._cambiar_funcion('submit_summer_survey',
  $a$if public.my_role() <> 'student' then$a$,
  $b$if public.my_role() is distinct from 'student' then$b$);

select public._cambiar_funcion('share_summer_proposal',
  $a$if v.teacher_id <> auth.uid() and not public.is_admin() then$a$,
  $b$if public.my_role() is null or (v.teacher_id <> auth.uid() and not public.is_admin()) then$b$);

select public._cambiar_funcion('transition_proposal',
  $a$  select * into v from public.schedule_proposals where id = p_proposal_id for update;$a$,
  $b$  if r is null then raise exception 'Tu cuenta no está activa'; end if;
  select * into v from public.schedule_proposals where id = p_proposal_id for update;$b$);

select public._cambiar_funcion('transition_proposal',
  $a$    if exists (select 1 from public.check_proposal(p_proposal_id) where conflict_type = 'aula_ocupada') then$a$,
  $b$    -- Enviar reemplaza el horario de cada sección: solo puede tocar las del propio docente
    select string_agg(distinct public.course_label(x.id), ', ') into v_new
    from public.proposal_slots ps join public.sections x on x.id = ps.section_id
    where ps.proposal_id = v.id
      and (x.teacher_id is distinct from v.teacher_id or x.period_id <> v.period_id);
    if v_new is not null then
      raise exception 'Estos cursos no están asignados a este docente: %. Quita sus bloques antes de enviar.', v_new;
    end if;
    if exists (select 1 from public.check_proposal(p_proposal_id) where conflict_type = 'aula_ocupada') then$b$);

-- Guardar bloques: ahora es la única puerta para escribir en una propuesta (security definer)
select public._cambiar_funcion('replace_proposal_slots',
  $a$  delete from public.proposal_slots where proposal_id = p_proposal_id;$a$,
  $b$  -- Solo secciones propias; las que ya estaban (curso reasignado después) se pueden conservar o quitar
  if exists (select 1
             from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) x
             where not exists (select 1 from public.sections s
                               join public.schedule_proposals p on p.id = p_proposal_id
                               where s.id = (x ->> 'section_id')::uuid
                                 and s.period_id = p.period_id and s.teacher_id = p.teacher_id)
               and not exists (select 1 from public.proposal_slots ps
                               where ps.proposal_id = p_proposal_id
                                 and ps.section_id = (x ->> 'section_id')::uuid)) then
    raise exception 'Solo puedes poner horario a tus propios cursos';
  end if;
  delete from public.proposal_slots where proposal_id = p_proposal_id;$b$);

select public._cambiar_funcion('replace_proposal_slots',
  $a$  if not exists (select 1 from public.schedule_proposals$a$,
  $b$  if public.my_role() is null then raise exception 'Tu cuenta no está activa'; end if;
  if not exists (select 1 from public.schedule_proposals$b$);

alter function public.replace_proposal_slots(uuid, jsonb) security definer;

drop function public._cambiar_funcion(text, text, text);

-- ---------- 3a: tablas y vistas ----------
-- Sin sesión solo se lee la lista de escuelas
revoke all on all tables in schema public from anon;
grant select on public.schools to anon;

-- TRUNCATE no pasa por las políticas de filas; nadie lo necesita desde la web
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Estas tablas solo se escriben desde funciones o triggers
revoke insert, update, delete on
  public.summer_surveys, public.summer_selections, public.summer_selection_prereqs, public.summer_demand_counts,
  public.schedule_proposals, public.proposal_slots,
  public.audit_log, public.approval_log, public.period_state_history,
  public.v_change_demand, public.v_plan_courses, public.v_published_sections, public.v_schedule, public.v_summer_demand
  from authenticated;
revoke insert, update on public.change_requests from authenticated;   -- el alumno sí puede retirar (delete) el suyo
revoke insert, delete on public.notifications from authenticated;     -- solo marca leído (read_at)

-- El nombre viene de las listas de la facultad: nadie se lo cambia
revoke update (full_name) on public.profiles from authenticated;

-- ---------- 3b: funciones ----------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as firma, p.prorettype = 'trigger'::regtype as es_trigger,
           has_function_privilege('authenticated', p.oid, 'execute') as con_sesion,
           has_function_privilege('service_role', p.oid, 'execute') as servicio
      from pg_proc p join pg_language l on l.oid = p.prolang
     where p.pronamespace = 'public'::regnamespace and l.lanname in ('sql', 'plpgsql')
  loop
    execute format('revoke execute on function %s from public, anon', f.firma);
    if f.es_trigger then
      execute format('revoke execute on function %s from authenticated', f.firma);
    elsif f.con_sesion then
      execute format('grant execute on function %s to authenticated', f.firma);
    end if;
    if f.servicio then
      execute format('grant execute on function %s to service_role', f.firma);
    end if;
  end loop;
end $$;

-- Las usan otras funciones, no la web; aceptaban el id de cualquier propuesta
revoke execute on function public.effective_slots(uuid, uuid) from authenticated;
revoke execute on function public.proposal_cycle_clashes(uuid) from authenticated;

-- ---------- 3c: lo que se cree en adelante nace cerrado para quien no tiene sesión ----------
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges for role postgres revoke execute on functions from public;
