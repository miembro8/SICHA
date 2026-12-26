-- Verano: con dos grupos se pagan los dos (Helfer, 26 dic): C = 8 · N · H · grupos / A.
-- Cuentan los grupos que el administrador abrió (sections_opened), no los sugeridos por el tope de alumnos.
-- «open_groups» va al final para no rehacer la vista.

create or replace view public.v_summer_demand with (security_invoker = true) as
with counts as (
  select period_id, course_id, interested, sure, optional from public.summer_demand_counts
)
select
  ap.id                                                       as period_id,
  c.id                                                        as course_id,
  c.code                                                      as course_code,
  c.name                                                      as course_name,
  c.credits,
  coalesce(ct.interested, 0)                                  as interested,
  coalesce(scs.min_interested, ap.default_min_interested)     as min_interested,
  coalesce(scs.section_capacity, ap.default_section_capacity) as section_capacity,
  case
    when coalesce(ct.interested, 0) <  coalesce(scs.min_interested, ap.default_min_interested) then 'insuficiente'
    when coalesce(ct.interested, 0) =  coalesce(scs.min_interested, ap.default_min_interested) then 'minimo_alcanzado'
    else 'superior_al_minimo'
  end                                                         as demand_status,
  ceil(coalesce(ct.interested, 0)::numeric
       / coalesce(scs.section_capacity, ap.default_section_capacity))::int as projected_sections,
  coalesce(scs.status, 'en_sondeo')                           as course_status,
  ct.sure, ct.optional,
  scs.weekly_hours,
  round(8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1), 2) as price_total,
  round(8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1) / nullif(ct.interested, 0), 2) as price_per_student,
  scs.sections_opened                                         as open_groups
from public.academic_periods ap
join counts ct                 on ct.period_id = ap.id
join public.courses c          on c.id = ct.course_id
left join public.summer_course_settings scs
       on scs.period_id = ap.id and scs.course_id = c.id
where ap.type = 'verano'
union all
-- Cursos configurados por el admin que aún no tienen interesados
select ap.id, c.id, c.code, c.name, c.credits, 0,
       coalesce(scs.min_interested, ap.default_min_interested),
       coalesce(scs.section_capacity, ap.default_section_capacity),
       'insuficiente', 0, scs.status,
       0, 0, scs.weekly_hours, round(8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1), 2), null,
       scs.sections_opened
from public.summer_course_settings scs
join public.academic_periods ap on ap.id = scs.period_id
join public.courses c on c.id = scs.course_id
where not exists (
  select 1 from public.summer_demand_counts d
  where d.period_id = scs.period_id and d.course_id = scs.course_id);
