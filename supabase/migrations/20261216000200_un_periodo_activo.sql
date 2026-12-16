-- =====================================================================
-- SICHA · Un solo periodo activo en total (Helfer, 16 dic 2026)
--   Verano y regular son etapas distintas: no pueden estar activos a la
--   vez, ni dos del mismo tipo. Al activar uno, los demás se desactivan.
-- =====================================================================
create unique index if not exists academic_periods_un_activo
  on public.academic_periods ((true)) where is_active;
