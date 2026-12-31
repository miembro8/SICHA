-- Las etapas del verano solo avanzan (Helfer, 31 dic). El orden de period_state es el de las etapas.
create function public.summer_no_step_back()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'Las etapas del verano no vuelven atrás. Actualiza la página para ver la etapa actual.';
end $$;
create trigger academic_periods_no_step_back before update of state on public.academic_periods
  for each row when (old.type = 'verano' and new.state < old.state)
  execute function public.summer_no_step_back();
