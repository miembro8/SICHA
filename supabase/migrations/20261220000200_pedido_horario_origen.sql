-- Helfer (20 dic): mostrar en cada pedido de cambio el horario de antes («de X a Y»).
-- Bloque de origen: el que señaló el alumno (slot_id) o, si no hay, el de igual duración (mismo día primero).
create or replace function public.request_origin(p_section_id uuid, p_slot_id uuid, p_day smallint, p_start time, p_end time)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object('day', ss.day_of_week, 'start', ss.start_time, 'end', ss.end_time, 'category', ss.category)
  from public.section_slots ss
  where ss.section_id = p_section_id
    and (ss.id = p_slot_id
         or (p_slot_id is null and p_start is not null and (ss.end_time - ss.start_time) = (p_end - p_start)))
  order by (ss.id = p_slot_id) desc nulls last, (ss.day_of_week = p_day) desc, ss.day_of_week, ss.start_time
  limit 1
$$;

-- Campo calculado para PostgREST: change_requests?select=*,from_slot
create or replace function public.from_slot(r public.change_requests)
returns jsonb language sql stable set search_path = ''
as $$ select public.request_origin(r.section_id, r.slot_id, r.proposed_day, r.proposed_start, r.proposed_end) $$;

create or replace view public.v_change_demand with (security_invoker = true) as
 WITH g AS (
         SELECT cr.period_id, cr.section_id, cr.proposal_key, cr.request_type,
            cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom,
            min(cr.details) AS details,
            (count(*))::integer AS supporters,
            min(cr.created_at) AS first_request_at,
            array_agg(cr.reason ORDER BY cr.created_at) AS reasons,
            (array_agg(cr.slot_id ORDER BY cr.created_at) FILTER (WHERE cr.slot_id IS NOT NULL))[1] AS slot_id
           FROM public.change_requests cr
          WHERE cr.status = ANY (ARRAY['pendiente'::public.change_request_status, 'en_revision'::public.change_request_status, 'en_conflicto'::public.change_request_status])
          GROUP BY cr.period_id, cr.section_id, cr.proposal_key, cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom
        )
 SELECT g.period_id, g.section_id, g.proposal_key, g.request_type, g.proposed_day, g.proposed_start, g.proposed_end,
    g.proposed_classroom, g.details, g.supporters, g.first_request_at, g.reasons,
    s.code AS section_code, c.code AS course_code, c.name AS course_name, s.teacher_id,
    rank() OVER (PARTITION BY g.section_id ORDER BY g.supporters DESC, g.first_request_at) AS rank,
    (count(*) OVER (PARTITION BY g.section_id) > 1) AS has_competitors,
    public.request_origin(g.section_id, g.slot_id, g.proposed_day, g.proposed_start, g.proposed_end) AS from_slot
   FROM g
     JOIN public.sections s ON s.id = g.section_id
     JOIN public.courses c ON c.id = s.course_id;
