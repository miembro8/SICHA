import { summerStageName } from './summerStages'
import { shortDate } from './localDate'

/* Temas del historial: qué tablas junta cada filtro */
export const HISTORY_AREAS = [
  { value: 'sondeo',    label: 'Respuestas del sondeo', tables: ['summer_surveys', 'summer_selections', 'summer_selection_prereqs'] },
  { value: 'pedidos',   label: 'Pedidos de cambio',     tables: ['change_requests'] },
  { value: 'guardados', label: 'Horarios guardados por alumnos', tables: ['saved_schedules', 'saved_schedule_sections'] },
  { value: 'horarios',  label: 'Horarios de docentes',  tables: ['schedule_proposals', 'proposal_slots', 'teacher_availability', 'sections', 'section_slots'] },
  { value: 'cuentas',   label: 'Cuentas y accesos',     tables: ['profiles', 'accesos', 'docentes'] },
  { value: 'creditos',  label: 'Créditos',              tables: ['student_records'] },
  { value: 'periodos',  label: 'Periodos y cursos de verano', tables: ['academic_periods', 'summer_course_settings'] },
  { value: 'pausas',    label: 'Mantenimiento',         tables: ['maintenance'] },
  { value: 'catalogo',  label: 'Cursos, planes y aulas', tables: ['courses', 'plan_courses', 'plan_prerequisites', 'relative_cycle_ranges', 'classrooms', 'schools', 'study_plans', 'announcements'] }
]

export const TABLE_LABEL = {
  summer_surveys: 'Sondeo de verano', summer_selections: 'Cursos elegidos en el sondeo',
  summer_selection_prereqs: 'Prerrequisitos declarados', change_requests: 'Pedido de cambio',
  saved_schedules: 'Horario guardado', saved_schedule_sections: 'Cursos de su horario guardado',
  schedule_proposals: 'Horario de un docente', proposal_slots: 'Bloques del horario',
  sections: 'Secciones', section_slots: 'Horario de las secciones', teacher_availability: 'Disponibilidad del docente',
  profiles: 'Cuenta', accesos: 'Lista de accesos', docentes: 'Registro de docentes',
  student_records: 'Créditos del alumno', academic_periods: 'Periodo', summer_course_settings: 'Curso de verano',
  courses: 'Curso', plan_courses: 'Plan de estudios', plan_prerequisites: 'Prerrequisitos del plan',
  relative_cycle_ranges: 'Rangos de ciclo relativo', classrooms: 'Aulas', schools: 'Escuelas',
  study_plans: 'Planes', announcements: 'Anuncios',
  maintenance: 'Mantenimiento'
}

export const ACTION_LABEL = { INSERT: 'Agregó', DELETE: 'Quitó', UPDATE: 'Cambió' }

const FIELD_LABEL = {
  status: 'estado', state: 'etapa', role: 'rol', is_active: 'activo', code: 'código', school_id: 'escuela',
  total_credits_approved: 'créditos aprobados', last_period_credits: 'créditos del último ciclo',
  last_period_code: 'último ciclo', source: 'origen',
  shared_at: 'compartido con los alumnos', returned_at: 'devuelto para corregir', version: 'versión',
  withdrawn_at: 'retirado', readded_at: 'vuelto a elegir', round: 'sondeo',
  final_confirmed_at: 'respondió el sondeo 2', change_confirmed_at: 'respondió en el plazo de cambio',
  payment_confirmed_at: 'respondió la confirmación final', consent_at: 'firma aprobada', payment_decided_at: 'confirmó o descartó sus cursos', payment_withdrawn_at: 'retirado en la confirmación final',
  is_open: 'abierta', is_default: 'predeterminado', capacity: 'cupos', reviewer_comment: 'comentario',
  details: 'detalle', note: 'nota', reason: 'motivo', docente: 'docente', es_prueba: 'cuenta de prueba',
  min_interested: 'mínimo de interesados', section_capacity: 'cupos por sección', sections_opened: 'grupos',
  letter_at: 'carta de los alumnos', signature_pending: 'falta en la carta', weekly_hours: 'horas por semana', dropped_at: 'descartado', payment_dropped_at: 'cerrado en la confirmación final', hour_cost: 'costo por hora',
  survey_closes_at: 'cierre del sondeo 1', confirmation_closes_at: 'cierre del sondeo 2', change_minutes: 'minutos del plazo de cambio', round2_missed_at: 'fecha del sondeo 2 que pasó sin cerrar',
  schedule_warned_for: 'aviso de lo que falta para cerrar', schedule_warned_soon_for: 'aviso de lo que falta para cerrar, 30 minutos antes', change_closes_at: 'fin del plazo de cambio', payment_corrections_close_at: 'fecha para corregir el formulario', payment_corrections_closed_at: 'cierre de las correcciones', payment_closes_at: 'cierre de la confirmación final', payment_closed_at: 'confirmación final cerrada', payment_form_url: 'enlace del formulario de pago', payment_decisions_closed_at: 'decisiones de los alumnos cerradas', payment_form_opened_at: 'formulario abierto a los alumnos', suggestions_close_at: 'cierre de sugerencias',
  enrollment_opens_at: 'inicio de matrícula', enrollment_url: 'enlace de matrícula',
  allow_advance: 'permite adelantar cursos', max_courses_per_student: 'máximo de cursos por alumno', max_credits_per_student: 'máximo de créditos por alumno',
  default_min_interested: 'mínimo por defecto', default_section_capacity: 'cupos por defecto',
  credits: 'créditos', cycle: 'ciclo', course_type: 'tipo', type: 'tipo',
  is_on: 'en mantenimiento', message: 'mensaje', started_at: 'inicio',
  min_credits: 'créditos desde', max_credits: 'créditos hasta'
}

const VALUE_LABEL = {
  student: 'Estudiante', secretary: 'Secretaría', teacher: 'Docente', admin: 'Administrador',
  borrador: 'Borrador', aprobada: 'Aceptado', rechazada: 'Rechazado', pendiente: 'Pendiente',
  en_revision: 'En revisión', en_conflicto: 'Con cruce', reemplazada: 'Reemplazado', sin_respuesta: 'No se aplicó',
  en_sondeo: 'En sondeo', confirmado: 'Se abre', descartado: 'No se abre',
  horarios_en_elaboracion: 'Horarios en elaboración'
}

function fieldValue(table, field, v) {
  if (v === null || v === undefined || v === '') return 'vacío'
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  if (/_at$/.test(field)) return shortDate(v)
  if (table === 'schedule_proposals' && v === 'aprobada') return 'Enviado como final'
  if (field === 'state') return VALUE_LABEL[v] ?? summerStageName(v)
  return VALUE_LABEL[v] ?? String(v)
}

/* «estado: Borrador → Enviado como final» */
export function fieldText(table, { field, from, to }) {
  const a = fieldValue(table, field, from)
  const b = fieldValue(table, field, to)
  if (field === 'label') return `antes: ${a}`
  return `${FIELD_LABEL[field] ?? field.replaceAll('_', ' ')}: ${a} → ${b}`
}
