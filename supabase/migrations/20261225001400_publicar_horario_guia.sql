-- Verano: una sola forma de publicar el horario guía (publish_schedule). Siempre guarda la copia y antes revisa
-- el plazo para cambiar de curso y los docentes que faltan enviar. El ciclo regular no cambia.

-- 1. En verano, un curso que no se abre no deja pendiente a su docente
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('public.period_pending_teachers', $a$     and not public.section_is_final(s.id)
$a$, $b$     and not public.section_is_final(s.id)
     and (s.is_open or (select ap.type from public.academic_periods ap where ap.id = p_period_id) <> 'verano')
$b$),
    ('public.period_unlinked_sections', $a$from public.sections where period_id = p_period_id and teacher_id is null)$a$,
      $b$from public.sections s where s.period_id = p_period_id and s.teacher_id is null
            and (s.is_open or (select ap.type from public.academic_periods ap where ap.id = p_period_id) <> 'verano'))$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(r.f::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo', r.f; end if;
    execute nuevo;
  end loop;
end $do$;

-- 2. publish_schedule revisa antes. p_allow_pending: el admin acepta publicar aunque falten docentes por enviar
drop function public.publish_schedule(uuid, text);
create function public.publish_schedule(p_period_id uuid, p_note text default null, p_allow_pending boolean default false)
returns public.schedule_versions
language plpgsql security definer set search_path to ''
as $$
declare
  v       public.schedule_versions;
  per     public.academic_periods;
  missing text;
begin
  if not public.is_admin() then raise exception 'Solo el administrador puede publicar el horario'; end if;
  select * into per from public.academic_periods where id = p_period_id for update;
  if not found then raise exception 'Periodo no encontrado'; end if;

  if per.type = 'verano' then
    if per.state::text not in ('cursos_confirmados', 'horario_publicado') then
      raise exception 'El horario guía se publica después de la decisión final de cursos';
    end if;
    if per.state::text = 'cursos_confirmados' and per.change_closes_at > now() then
      raise exception 'El plazo para cambiar de curso sigue abierto hasta el %. Espera a que cierre o ciérralo antes de publicar.',
        to_char(per.change_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI');
    end if;
    if not coalesce(p_allow_pending, false) then
      select string_agg(teacher_name, ', ') into missing from public.period_pending_teachers(p_period_id);
      if missing is not null then raise exception 'Faltan enviar su horario final: %', missing; end if;
    end if;
  end if;

  insert into public.schedule_versions (period_id, version, note, snapshot, published_by)
  values (
    p_period_id,
    coalesce((select max(version) from public.schedule_versions where period_id = p_period_id), 0) + 1,
    p_note,
    coalesce((select jsonb_agg(to_jsonb(s) order by s.course_code, s.section_code, s.day_of_week, s.start_time)
              from public.v_schedule s where s.period_id = p_period_id
                -- en verano, solo los cursos que se abren
                and (per.type <> 'verano' or exists (select 1 from public.sections x where x.id = s.section_id and x.is_open))),
             '[]'::jsonb),
    auth.uid())
  returning * into v;

  perform public.set_period_state(p_period_id, 'horario_publicado', 'Versión ' || v.version);
  return v;
end $$;
revoke all on function public.publish_schedule(uuid, text, boolean) from public, anon;
grant execute on function public.publish_schedule(uuid, text, boolean) to authenticated, service_role;

-- 3. Ningún otro camino publica el verano: la copia tiene que haberse guardado en la misma transacción
create function public.summer_publish_guard() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if not exists (select 1 from public.schedule_versions where period_id = new.id and published_at = now()) then
    raise exception 'Publica el horario guía con «Publicar horario guía»: así se revisa y se guarda una copia';
  end if;
  return new;
end $$;
revoke all on function public.summer_publish_guard() from public, anon, authenticated;
create trigger academic_periods_summer_publish_guard
  before update of state on public.academic_periods
  for each row
  when (new.type = 'verano' and new.state = 'horario_publicado' and old.state is distinct from new.state)
  execute function public.summer_publish_guard();
