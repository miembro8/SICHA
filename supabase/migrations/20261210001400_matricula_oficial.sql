-- =====================================================================
-- SICHA · 14 · Aviso de la matrícula oficial (la hace la UNI, no SICHA)
-- El admin indica cuándo abre la matrícula oficial y el enlace al portal.
-- =====================================================================
alter table public.academic_periods
  add column if not exists enrollment_opens_at timestamptz,
  add column if not exists enrollment_url text
    check (enrollment_url is null or enrollment_url ~* '^https://');
