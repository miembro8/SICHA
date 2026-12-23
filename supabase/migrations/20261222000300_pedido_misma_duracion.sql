-- Helfer (22 dic, recomendado): un pedido de cambio mueve la clase, no cambia cuántas horas dura.
create or replace function public.reject_duration_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.request_type = 'mover_horario' and new.from_start is not null
     and (new.proposed_end - new.proposed_start) <> (new.from_end - new.from_start) then
    raise exception 'El nuevo horario debe durar lo mismo que la clase actual (% h).',
      round(extract(epoch from (new.from_end - new.from_start)) / 3600.0, 1);
  end if;
  return new;
end $$;

-- Va después de change_requests_fill_origin (los triggers se ejecutan por orden alfabético)
create trigger change_requests_keep_duration
  before insert on public.change_requests
  for each row execute function public.reject_duration_change();
