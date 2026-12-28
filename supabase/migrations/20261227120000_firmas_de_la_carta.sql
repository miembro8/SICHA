-- Verano: quien elige un curso que ya tiene carta primero tiene que firmarla (Helfer, 27 dic).
--   · Queda «falta firmar»: no cuenta para el total ni para el precio, y todavía puede quitar el curso.
--   · Cuando el admin recibe su firma, lo agrega con confirm_summer_signature: cuenta y queda fijo como los demás.
--   · Las cartas y las firmas se registran hasta que cierra el sondeo 2. Ahí sale del curso quien no firmó, y desde
--     entonces nadie entra a un curso con carta. Lo único posible después es retirarse, y solo quien no firmó una carta.
--   · Para marcar la carta el curso debe tener alumnos y docente. El horario y el precio pueden faltar.
-- Reemplaza la regla de 20261227110000: «quien lo elige después también queda fijo».

alter table public.summer_selections add column signature_pending boolean not null default false;
comment on column public.summer_selections.signature_pending is
  'Eligió un curso que ya tenía carta y falta que el admin registre su firma. Mientras tanto no cuenta en la demanda. Se cambia con confirm_summer_signature.';
grant select (signature_pending) on public.summer_selections to authenticated;

-- ---------- La demanda no cuenta a quien falta firmar ----------
create or replace function public.bump_summer_demand()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_period uuid;
  n int;     -- 0 si falta su firma: no suma, pero la fila se toca igual para que el panel del admin se actualice en vivo
begin
  if tg_op in ('INSERT', 'UPDATE') and new.withdrawn_at is null then
    n := (not new.signature_pending)::int;
    select period_id into v_period from public.summer_surveys where id = new.survey_id;
    insert into public.summer_demand_counts as d (period_id, course_id, interested, sure, optional)
    values (v_period, new.course_id, n,
            n * (new.commitment is not distinct from 'seguro')::int, n * (new.commitment is not distinct from 'opcional')::int)
    on conflict (period_id, course_id) do update
      set interested = d.interested + excluded.interested, sure = d.sure + excluded.sure,
          optional = d.optional + excluded.optional, updated_at = now();
  end if;
  if tg_op in ('DELETE', 'UPDATE') and old.withdrawn_at is null then
    n := (not old.signature_pending)::int;
    select period_id into v_period from public.summer_surveys where id = old.survey_id;
    update public.summer_demand_counts
       set interested = greatest(interested - n, 0),
           sure       = greatest(sure - n * (old.commitment is not distinct from 'seguro')::int, 0),
           optional   = greatest(optional - n * (old.commitment is not distinct from 'opcional')::int, 0),
           updated_at = now()
     where period_id = v_period and course_id = old.course_id;
  end if;
  return null;
end $$;
create or replace trigger summer_selections_demand
  after insert or delete or update of course_id, withdrawn_at, commitment, signature_pending on public.summer_selections
  for each row execute function public.bump_summer_demand();

-- ---------- Entrar a un curso con carta ----------
create function public.summer_letter_entry() returns trigger
language plpgsql security definer set search_path to ''
as $$
declare
  v_period uuid;
  v_state  text;
  v_letter timestamptz;
begin
  select sv.period_id, ap.state::text into v_period, v_state
    from public.summer_surveys sv join public.academic_periods ap on ap.id = sv.period_id where sv.id = new.survey_id;
  -- Con bloqueo: si el admin está marcando la carta, espera y ve el resultado
  select letter_at into v_letter from public.summer_course_settings
   where period_id = v_period and course_id = new.course_id for share;
  if v_letter is not null and v_state not in ('sondeo_abierto', 'cursos_en_evaluacion', 'confirmacion_final') then
    raise exception '% se abre con carta y ya no entran más alumnos',
      (select public.pretty_course_name(name) from public.courses where id = new.course_id);
  end if;
  new.signature_pending := v_letter is not null;
  return new;
end $$;
revoke all on function public.summer_letter_entry() from public, anon, authenticated;
create trigger summer_selections_letter_insert before insert on public.summer_selections
  for each row when (new.withdrawn_at is null) execute function public.summer_letter_entry();
create trigger summer_selections_letter_return before update of withdrawn_at on public.summer_selections
  for each row when (old.withdrawn_at is not null and new.withdrawn_at is null) execute function public.summer_letter_entry();

-- Quien todavía no firma sí puede salir
create or replace trigger summer_selections_letter_delete before delete on public.summer_selections
  for each row when (old.withdrawn_at is null and not old.signature_pending) execute function public.summer_letter_guard();
create or replace trigger summer_selections_letter_withdraw before update of withdrawn_at on public.summer_selections
  for each row when (old.withdrawn_at is null and new.withdrawn_at is not null and not old.signature_pending)
  execute function public.summer_letter_guard();

-- Sin carta (la quitó el admin o el curso dejó de abrirse) no hay firma que esperar: todos cuentan
create function public.summer_letter_removed() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  update public.summer_selections se set signature_pending = false
    from public.summer_surveys sv
   where sv.id = se.survey_id and sv.period_id = new.period_id and se.course_id = new.course_id and se.signature_pending;
  return null;
end $$;
revoke all on function public.summer_letter_removed() from public, anon, authenticated;
create trigger summer_course_settings_letter_removed after update on public.summer_course_settings
  for each row when (old.letter_at is not null and new.letter_at is null) execute function public.summer_letter_removed();

-- ---------- El admin registra la firma ----------
create function public.confirm_summer_signature(p_period_id uuid, p_course_id uuid, p_student_id uuid) returns void
language plpgsql security definer set search_path to ''
as $$
declare
  v_state  text;
  v_name   text;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  -- Con bloqueo: el cierre del sondeo 2 saca a quien no firmó, y no debe cruzarse con esto
  select state::text into v_state from public.academic_periods where id = p_period_id and type = 'verano' for share;
  if v_state is null then raise exception 'Este periodo no es de verano'; end if;
  if v_state not in ('sondeo_abierto', 'cursos_en_evaluacion', 'confirmacion_final') then
    raise exception 'El sondeo 2 ya cerró: no se agregan más firmas';
  end if;
  perform 1 from public.summer_course_settings
    where period_id = p_period_id and course_id = p_course_id and letter_at is not null for share;
  if not found then raise exception 'Este curso ya no tiene carta'; end if;

  update public.summer_selections se set signature_pending = false
    from public.summer_surveys sv
   where sv.id = se.survey_id and sv.period_id = p_period_id and sv.student_id = p_student_id
     and se.course_id = p_course_id and se.withdrawn_at is null and se.signature_pending;
  if not found then
    if exists (select 1 from public.summer_selections se join public.summer_surveys sv on sv.id = se.survey_id
                where sv.period_id = p_period_id and sv.student_id = p_student_id
                  and se.course_id = p_course_id and se.withdrawn_at is null) then return; end if;   -- ya estaba registrada
    raise exception 'El alumno ya no tiene marcado este curso';
  end if;

  select public.pretty_course_name(name) into v_name from public.courses where id = p_course_id;
  perform public.notify(array[p_student_id], 'sondeo', v_name || ': tu firma ya está registrada',
    'Ya cuentas en este curso y tu lugar es fijo: no puedes quitarlo ni retirarte.', '/verano');
end $$;
revoke all on function public.confirm_summer_signature(uuid, uuid, uuid) from public, anon;
grant execute on function public.confirm_summer_signature(uuid, uuid, uuid) to authenticated;

-- ---------- Al cerrar el sondeo 2 (a mano o por la fecha), sale quien no firmó ----------
create function public.summer_drop_unsigned() returns trigger
language plpgsql security definer set search_path to ''
as $$
declare r record;
begin
  for r in
    with fuera as (
      update public.summer_selections se set withdrawn_at = now(), signature_pending = false
        from public.summer_surveys sv
       where sv.id = se.survey_id and sv.period_id = new.id and se.withdrawn_at is null and se.signature_pending
      returning se.course_id, sv.student_id)
    select f.course_id, public.pretty_course_name(c.name) as name, array_agg(f.student_id) as students
      from fuera f join public.courses c on c.id = f.course_id group by f.course_id, c.name
  loop
    perform public.notify(r.students, 'sondeo', r.name || ': saliste del curso',
      'Se abre con carta y tu firma no llegó antes del cierre del sondeo 2.', '/verano');
  end loop;
  return null;
end $$;
revoke all on function public.summer_drop_unsigned() from public, anon, authenticated;
create trigger academic_periods_drop_unsigned after update of state on public.academic_periods
  for each row when (new.type = 'verano' and old.state is distinct from new.state
                     and new.state::text in ('sondeo_2_cerrado', 'cursos_confirmados'))
  execute function public.summer_drop_unsigned();

-- ---------- Lo que ya existía ----------
do $do$
declare def text; r record;
begin
  for r in select * from (values
    -- Después del sondeo 2 la carta ya no se marca ni se quita
    ('set_summer_letter', $a$  if public.summer_is_final(p_period_id) then
    raise exception 'Los cursos del verano ya son definitivos: la carta ya no se puede marcar ni quitar';$a$,
     $b$  if per.state::text not in ('configuracion', 'sondeo_abierto', 'sondeo_cerrado', 'cursos_en_evaluacion', 'confirmacion_final') then
    raise exception 'El sondeo 2 ya cerró: la carta ya no se puede marcar ni quitar';$b$),
    ('set_summer_letter', $a$select * into per from public.academic_periods where id = p_period_id;$a$,
     $b$select * into per from public.academic_periods where id = p_period_id for share;$b$),
    ('set_summer_letter', $a$    if cardinality(v_now) = 0 then$a$,
     $b$    if not exists (select 1 from public.sections where period_id = p_period_id and course_id = p_course_id and is_open)
       or exists (select 1 from public.sections where period_id = p_period_id and course_id = p_course_id and is_open
                    and teacher_name is null and teacher_id is null) then
      raise exception 'Antes asigna el docente: la carta necesita alumnos y docente';
    end if;
    if cardinality(v_now) = 0 then$b$),
    -- Plazo para cambiar de curso: los cursos con carta no se ofrecen a quien no está en ellos
    ('summer_round2_options', $a$    and (st.status = 'confirmado' or per.state::text <> 'cursos_confirmados')$a$,
     $b$    and (st.status = 'confirmado' or per.state::text <> 'cursos_confirmados')
    and (scs.letter_at is null or per.state::text <> 'cursos_confirmados' or (m.id is not null and m.withdrawn_at is null))$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> 1 then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60);
    end if;
    execute replace(def, r.antes, r.despues);
  end loop;
end $do$;
