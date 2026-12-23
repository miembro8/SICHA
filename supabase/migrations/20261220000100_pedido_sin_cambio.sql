-- Helfer (20 dic): no se puede pedir el mismo horario que ya tiene el bloque (sería redundante).
create or replace function public.reject_same_slot_request()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.request_type = 'mover_horario' and exists (
       select 1 from public.section_slots ss
        where ss.section_id = new.section_id
          and (new.slot_id is null or ss.id = new.slot_id)
          and ss.day_of_week = new.proposed_day
          and ss.start_time = new.proposed_start and ss.end_time = new.proposed_end) then
    raise exception 'Ese es el horario actual de la clase. Elige otro día u hora.';
  end if;
  return new;
end $$;

create trigger change_requests_reject_same_slot
  before insert on public.change_requests
  for each row execute function public.reject_same_slot_request();
