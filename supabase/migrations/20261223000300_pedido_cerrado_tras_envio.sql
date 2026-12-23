-- Helfer, 23 dic: cuando el docente ya envió su horario final, esa sección no recibe más pedidos.
-- Si el admin le devuelve el horario (vuelve a borrador), los pedidos se reabren.
-- Tampoco se piden cambios con el horario ya publicado: solo en «Horarios en elaboración».

create or replace function public.section_is_final(p_section_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select sp.status = 'aprobada'
      from public.sections s
      join public.schedule_proposals sp on sp.period_id = s.period_id and sp.teacher_id = s.teacher_id
     where s.id = p_section_id
     order by sp.version desc, sp.created_at desc
     limit 1), false)
$$;
grant execute on function public.section_is_final(uuid) to authenticated;

create or replace function public.reject_request_when_final() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select state from public.academic_periods where id = new.period_id) <> 'horarios_en_elaboracion' then
    raise exception 'En esta etapa ya no se reciben pedidos de cambio.';
  end if;
  if public.section_is_final(new.section_id) then
    raise exception 'El docente ya envió el horario final de este curso. Ya no se reciben pedidos.';
  end if;
  return new;
end $$;

create trigger change_requests_closed_when_final before insert on public.change_requests
  for each row execute function public.reject_request_when_final();
