-- =====================================================================
-- SICHA · Quitar las notas (Helfer, 25 dic)
-- SICHA ya no usa notas ni promedios. Se eliminan:
--   · student_period_grades: notas por periodo (nunca se cargó, 0 filas).
--   · gpa_ranges: rangos de promedio → créditos máximos (5 filas fijas).
-- Sus políticas se van con cada tabla. Ninguna vista ni función las usa.
-- Los créditos aprobados (student_records) se conservan: de ahí sale el
-- ciclo relativo.
-- =====================================================================

-- Si alguien cargó notas antes de aplicar esto, se detiene y no borra nada.
do $$
begin
  if exists (select 1 from public.student_period_grades) then
    raise exception 'student_period_grades tiene filas; revisar antes de borrar';
  end if;
end $$;

-- Sin «cascade»: si algo dependiera de estas tablas, falla en vez de arrastrarlo.
drop table public.student_period_grades;
drop table public.gpa_ranges;
