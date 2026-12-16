-- =====================================================================
-- SICHA · Pedidos de cambio agrupados por sección, para el alumno
--   El alumno ve, sin nombres, cuántos compañeros piden cada cambio de
--   una sección y si él ya se sumó. Así puede «sumarse» con un clic.
-- =====================================================================
create or replace function public.section_change_groups(p_section_id uuid)
returns table (request_type public.change_request_type, proposed_day smallint,
               proposed_start time, proposed_end time, details text,
               supporters int, mine boolean, my_status public.change_request_status)
language sql stable security definer set search_path = ''
as $$
  select cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end,
         min(cr.details),
         count(*) filter (where cr.status in ('pendiente','en_revision','en_conflicto'))::int,
         bool_or(cr.student_id = auth.uid()),
         max(cr.status::text) filter (where cr.student_id = auth.uid())::public.change_request_status
  from public.change_requests cr
  where cr.section_id = p_section_id
    and auth.uid() is not null
  group by cr.proposal_key, cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end
  having count(*) filter (where cr.status in ('pendiente','en_revision','en_conflicto')) > 0
      or bool_or(cr.student_id = auth.uid())
  order by 6 desc
$$;
revoke all on function public.section_change_groups(uuid) from public, anon;
grant execute on function public.section_change_groups(uuid) to authenticated;
