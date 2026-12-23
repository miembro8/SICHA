-- Helfer, 23 dic: «Horarios enviados» muestra solo los del periodo activo, y al publicar
-- el admin ve qué docentes aún no envían su horario final.

create or replace function public.proposals_waiting_for_me()
returns setof public.schedule_proposals language sql stable security definer set search_path = '' as $$
  select p.* from public.schedule_proposals p
  join public.academic_periods ap on ap.id = p.period_id and ap.is_active
  where public.my_role() = 'admin' and p.status = 'aprobada'
  order by p.submitted_at desc nulls last
$$;

-- Docentes con secciones en el periodo cuyo último horario aún no está enviado
create or replace function public.period_pending_teachers(p_period_id uuid)
returns table(teacher_id uuid, teacher_name text, sections int, has_draft boolean)
language sql stable security definer set search_path = '' as $$
  select s.teacher_id, coalesce(pr.full_name, min(s.teacher_name)), count(*)::int,
         exists (select 1 from public.schedule_proposals sp
                  where sp.period_id = p_period_id and sp.teacher_id = s.teacher_id)
    from public.sections s
    left join public.profiles pr on pr.id = s.teacher_id
   where public.my_role() = 'admin' and s.period_id = p_period_id and s.teacher_id is not null
     and not public.section_is_final(s.id)
   group by s.teacher_id, pr.full_name
   order by 2
$$;
grant execute on function public.period_pending_teachers(uuid) to authenticated;

-- Secciones del periodo sin cuenta de docente vinculada (no pueden enviar: salen con el horario actual)
create or replace function public.period_unlinked_sections(p_period_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select case when public.my_role() = 'admin'
    then (select count(*)::int from public.sections where period_id = p_period_id and teacher_id is null)
    else 0 end
$$;
grant execute on function public.period_unlinked_sections(uuid) to authenticated;
