-- Verano: publicado el horario guía, el precio también es definitivo (costo de la hora y horas por semana).
-- El enlace de matrícula sí se puede seguir cambiando. El ciclo regular no cambia.

create function public.summer_final_price_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  if public.summer_is_final(new.period_id) then
    raise exception 'El horario guía ya se publicó y es definitivo: el precio y los cursos ya no se pueden cambiar';
  end if;
  return new;
end $$;
revoke all on function public.summer_final_price_guard() from public, anon, authenticated;
create trigger summer_course_settings_final_guard
  before insert or update on public.summer_course_settings
  for each row execute function public.summer_final_price_guard();

create function public.summer_final_hour_cost_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  raise exception 'El horario guía ya se publicó y es definitivo: el costo de la hora ya no se puede cambiar';
end $$;
revoke all on function public.summer_final_hour_cost_guard() from public, anon, authenticated;
create trigger academic_periods_summer_hour_cost_guard
  before update of hour_cost on public.academic_periods
  for each row
  when (old.type = 'verano' and old.state in ('horario_publicado', 'cerrado')
        and old.hour_cost is distinct from new.hour_cost)
  execute function public.summer_final_hour_cost_guard();
