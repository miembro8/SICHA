-- =====================================================================
-- SICHA · 12 · En verano no hay solicitudes de cambio de horario.
-- (Las solicitudes y el horario de partida son solo del ciclo regular;
--  en verano el horario se arma desde cero.)
-- =====================================================================
create or replace function public.block_summer_change_requests()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select type from public.academic_periods where id = new.period_id) = 'verano' then
    raise exception 'En el ciclo de verano no se piden cambios de horario';
  end if;
  return new;
end $$;

drop trigger if exists change_requests_no_summer on public.change_requests;
create trigger change_requests_no_summer
  before insert on public.change_requests
  for each row execute function public.block_summer_change_requests();
