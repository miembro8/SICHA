-- =====================================================================
-- SICHA · Dispersión desde el ciclo relativo (Helfer, 16 dic, regla final)
--   Se toma el ciclo relativo N de la franja de créditos (60 cr. en EPIES
--   → 3.er ciclo) y, siendo optimistas, se asume que completa N. Dispersión
--   N+1..N+3; el alumno ve del 1.º hasta N+3 (se amplía a propósito).
-- =====================================================================
create or replace function public.my_dispersion(p_period_id uuid default null)
returns table (completed_cycle int, window_from int, window_to int)
language sql stable security definer set search_path = ''
as $$
  select n, n + 1, n + 3
  from (select least(coalesce(relative_cycle, 0), 10)::int as n
        from public.my_academic_context(p_period_id)) x
$$;
