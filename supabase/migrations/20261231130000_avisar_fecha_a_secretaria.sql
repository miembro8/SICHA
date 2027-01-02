-- La secretaría se entera al momento cuando el administrador pone, cambia o quita la fecha de cierre del sondeo 2 (Helfer, 1 ene).
-- Antes solo le llegaba «Faltan horarios», un día y 30 minutos antes, y nunca si ya había compartido todo.
alter table public.academic_periods add column secretary_told_at timestamptz;   -- último aviso de fecha, para no repetirlo con «Faltan horarios»

create function public.summer_tell_new_deadline()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_missing text;
begin
  if new.type <> 'verano' or not new.is_active or new.state is distinct from old.state
     or new.state::text not in ('cursos_en_evaluacion', 'confirmacion_final')
     or new.confirmation_closes_at is not distinct from old.confirmation_closes_at
     or new.confirmation_closes_at <= now() then
    return new;
  end if;
  select string_agg(course_name, ', ' order by course_name) filter (where needs_schedule) into v_missing from public.summer_closing_gaps(new.id);
  perform public.notify(public.secretary_ids(), 'propuesta',
    case when new.confirmation_closes_at is null then 'El sondeo 2 ya no tiene fecha de cierre'
         when old.confirmation_closes_at is null then 'El sondeo 2 cierra el ' || to_char(new.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI')
         else 'Cambió la fecha: el sondeo 2 cierra el ' || to_char(new.confirmation_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI') end,
    case when v_missing is null then 'Los horarios que hacen falta ya están compartidos.'
         else 'Falta compartir el horario de: ' || v_missing || '. Sin eso, el sondeo 2 no puede cerrar.' end,
    '/secretaria/horarios');
  new.secretary_told_at := now();
  return new;
end $$;
revoke execute on function public.summer_tell_new_deadline() from public, anon, authenticated;
create trigger summer_tell_new_deadline before update of confirmation_closes_at on public.academic_periods
  for each row execute function public.summer_tell_new_deadline();

-- El aviso de «Faltan horarios» no se repite si acaba de recibir la fecha con los mismos faltantes
do $do$
declare def text := pg_get_functiondef('public.summer_warn_missing_schedules()'::regprocedure); nuevo text;
begin
  nuevo := replace(def, 'if v_schedules is not null then', 'if v_schedules is not null and (v.secretary_told_at is null or v.secretary_told_at < now() - interval ''2 minutes'') then');
  if nuevo = def then raise exception 'summer_warn_missing_schedules cambió'; end if;
  execute nuevo;
end $do$;
