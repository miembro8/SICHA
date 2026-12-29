/**
 * Ciclo regular en curso. Si student_records.last_period_code aún no lo incluye
 * (faltan exámenes), se pregunta cuántos créditos espera aprobar el alumno en él
 * y se suman a su historial.
 * Ajustar cuando cambie el ciclo en curso.
 */
export const EXPECTED_LAST_PERIOD_CODE = '2026-2'

/** Máximo de créditos que se pueden aprobar en un ciclo (la base aplica el mismo límite). */
export const MAX_PERIOD_CREDITS = 28

/** Verano: máximo de créditos por alumno, sumando sus cursos, si el periodo no trae el suyo. */
export const DEFAULT_SUMMER_CREDITS = 11

/** Verano: máximo de cursos por alumno. */
export const MAX_SUMMER_COURSES = 2
