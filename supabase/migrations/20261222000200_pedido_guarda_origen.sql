-- El horario de origen se guarda al crear el pedido (los bloques cambian de id cuando el docente envía su horario).
alter table public.change_requests
  add column if not exists from_day smallint,
  add column if not exists from_start time,
  add column if not exists from_end time;

create or replace function public.fill_request_origin()
returns trigger language plpgsql set search_path = ''
as $$
declare o jsonb;
begin
  if new.request_type = 'mover_horario' and new.from_day is null then
    o := public.request_origin(new.section_id, new.slot_id, new.proposed_day, new.proposed_start, new.proposed_end);
    new.from_day := (o->>'day')::smallint;
    new.from_start := (o->>'start')::time;
    new.from_end := (o->>'end')::time;
  end if;
  return new;
end $$;

create trigger change_requests_fill_origin
  before insert on public.change_requests
  for each row execute function public.fill_request_origin();

update public.change_requests r
   set from_day = (o->>'day')::smallint, from_start = (o->>'start')::time, from_end = (o->>'end')::time
  from (select id, public.request_origin(section_id, slot_id, proposed_day, proposed_start, proposed_end) o
          from public.change_requests where request_type = 'mover_horario' and from_day is null) x
 where x.id = r.id;

create or replace function public.from_slot(r public.change_requests)
returns jsonb language sql stable set search_path = ''
as $$
  select case when r.from_day is not null
              then jsonb_build_object('day', r.from_day, 'start', r.from_start, 'end', r.from_end)
              else public.request_origin(r.section_id, r.slot_id, r.proposed_day, r.proposed_start, r.proposed_end) end
$$;

create or replace view public.v_change_demand with (security_invoker = true) as
 WITH g AS (
         SELECT cr.period_id, cr.section_id, cr.proposal_key, cr.request_type,
            cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom,
            min(cr.details) AS details,
            (count(*))::integer AS supporters,
            min(cr.created_at) AS first_request_at,
            array_agg(cr.reason ORDER BY cr.created_at) AS reasons,
            (array_agg(cr.slot_id ORDER BY cr.created_at) FILTER (WHERE cr.slot_id IS NOT NULL))[1] AS slot_id,
            (array_agg(jsonb_build_object('day', cr.from_day, 'start', cr.from_start, 'end', cr.from_end) ORDER BY cr.created_at)
               FILTER (WHERE cr.from_day IS NOT NULL))[1] AS from_j
           FROM public.change_requests cr
          WHERE cr.status = ANY (ARRAY['pendiente'::public.change_request_status, 'en_revision'::public.change_request_status, 'en_conflicto'::public.change_request_status])
          GROUP BY cr.period_id, cr.section_id, cr.proposal_key, cr.request_type, cr.proposed_day, cr.proposed_start, cr.proposed_end, cr.proposed_classroom
        )
 SELECT g.period_id, g.section_id, g.proposal_key, g.request_type, g.proposed_day, g.proposed_start, g.proposed_end,
    g.proposed_classroom, g.details, g.supporters, g.first_request_at, g.reasons,
    s.code AS section_code, c.code AS course_code, c.name AS course_name, s.teacher_id,
    rank() OVER (PARTITION BY g.section_id ORDER BY g.supporters DESC, g.first_request_at) AS rank,
    (count(*) OVER (PARTITION BY g.section_id) > 1) AS has_competitors,
    coalesce(g.from_j, public.request_origin(g.section_id, g.slot_id, g.proposed_day, g.proposed_start, g.proposed_end)) AS from_slot
   FROM g
     JOIN public.sections s ON s.id = g.section_id
     JOIN public.courses c ON c.id = s.course_id;
