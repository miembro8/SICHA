-- Aprueba varias firmas a la vez, según el Excel revisado. Se aplican todas o ninguna: si la lista cambió,
-- approve_summer_signature falla y no queda a medias. p_removed: aprobadas antes que ahora no están confirmadas.
create function public.apply_summer_signatures(p_period_id uuid, p_approved uuid[], p_removed uuid[] default '{}')
returns void language plpgsql security definer set search_path = ''
as $$
declare v uuid;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Solo el administrador'; end if;
  if p_approved && p_removed then raise exception 'Un alumno está a la vez confirmado y sin confirmar'; end if;
  foreach v in array coalesce(p_approved, '{}') loop
    perform public.approve_summer_signature(p_period_id, v, true);
  end loop;
  foreach v in array coalesce(p_removed, '{}') loop
    perform public.approve_summer_signature(p_period_id, v, false);
  end loop;
end $$;
revoke execute on function public.apply_summer_signatures(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.apply_summer_signatures(uuid, uuid[], uuid[]) to authenticated;
