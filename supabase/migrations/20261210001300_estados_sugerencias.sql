-- =====================================================================
-- SICHA · 13 · Nuevas etapas del verano (van en su propia migración porque
--             un valor nuevo de enum no se puede usar en la misma transacción)
--   sondeo → cursos en evaluación → SUGERENCIAS → CONFIRMACIÓN FINAL →
--   cursos confirmados (recuento final + aprobación) → horario guía → cerrado
-- =====================================================================
alter type public.period_state add value if not exists 'sugerencias' after 'cursos_en_evaluacion';
alter type public.period_state add value if not exists 'confirmacion_final' after 'sugerencias';
