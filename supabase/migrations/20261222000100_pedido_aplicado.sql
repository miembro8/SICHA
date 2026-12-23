-- ¿El horario pedido ya está en el horario vigente de la sección? (campo calculado: change_requests?select=*,is_applied)
create or replace function public.is_applied(r public.change_requests)
returns boolean language sql stable set search_path = ''
as $$
  select r.request_type = 'mover_horario' and exists (
    select 1 from public.section_slots ss
     where ss.section_id = r.section_id and ss.day_of_week = r.proposed_day
       and ss.start_time = r.proposed_start and ss.end_time = r.proposed_end)
$$;
