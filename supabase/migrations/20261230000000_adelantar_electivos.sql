-- =====================================================================
-- SICHA · Verano: el curso de adelanto también puede ser electivo
-- (nuevo reglamento, art. 20, prioridad 7; Helfer 29 dic)
-- =====================================================================
-- Los electivos y electivos complementarios corresponden desde el 6.º ciclo relativo. Con «Adelantar
-- cursos» habilitado, el alumno de 5.º también los ve, y cuentan como su único adelanto.
-- Los de 4.º o menos siguen sin verlos y desde 6.º no cambia nada.
-- Vale en el sondeo 1, el sondeo 2 y el plazo de cambio: los tres validan con estas dos funciones.

create or replace function public.summer_extra_advances(p_period_id uuid, p_ids uuid[]) returns text
language sql stable security definer set search_path = ''
as $$
  select case when count(*) > 1 then string_agg(public.pretty_course_name(v.course_name), ' y ' order by v.course_code) end
    from public.my_academic_context(p_period_id) ctx
    join public.v_plan_courses v on v.school_id = ctx.school_id
   where v.course_id = any (p_ids)
     and case when v.course_type = 'obligatorio' then v.cycle else 6 end > ctx.relative_cycle
$$;

do $do$
declare
  def text := pg_get_functiondef('public.my_eligible_courses'::regproc);
  antes text := $a$(v.course_type <> 'obligatorio' and ctx.relative_cycle >= 6)$a$;
begin
  if (length(def) - length(replace(def, antes, ''))) / length(antes) <> 1 then
    raise exception 'my_eligible_courses cambió: revisar el reemplazo';
  end if;
  execute replace(def, antes, $b$(v.course_type <> 'obligatorio' and ctx.relative_cycle
              + case when (select p.allow_advance from public.academic_periods p where p.id = p_period_id) then 1 else 0 end >= 6)$b$);
end $do$;
