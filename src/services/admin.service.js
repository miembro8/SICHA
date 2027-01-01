import { supabase } from './supabase'
import { splitName } from '../shared/splitName'

/* ---------- Usuarios ---------- */
export async function listUsers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, code, role, is_active, school_id, created_at, schools (code)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

/* Correo que podrá entrar con Google como secretaría */
export async function addSecretary({ email, fullName }) {
  const { error } = await supabase.rpc('add_secretary', { p_email: email, p_full_name: fullName })
  // El mensaje de la base manda a «Cambiar rol», un botón que la web ya no tiene
  if (error?.message.includes('Esa persona ya entró a SICHA')) {
    throw new Error('Esa persona ya entró a SICHA. Búscala en la lista para ver su rol; aquí no se puede cambiar.')
  }
  if (error) throw error
}

/* Nombres del registro de docentes. Los docentes no tienen cuenta */
export async function listDocentes() {
  const { data, error } = await supabase.from('docentes').select('full_name').order('full_name')
  if (error) throw error
  return (data ?? []).map(d => d.full_name)
}

/* ---------- Historial: quién cambió qué y cuándo ---------- */
export async function getHistory({ before = null, role = null, search = null, tables = null } = {}) {
  const { data, error } = await supabase.rpc('admin_history', {
    p_before: before, p_role: role || null, p_search: search || null, p_tables: tables
  })
  if (error) throw error
  return data
}

/* ---------- Periodos ---------- */
export async function createPeriod({ code, type, name, surveyClosesAt }) {
  const { data, error } = await supabase
    .from('academic_periods')
    .insert({ code: code.trim(), type, name: name.trim(), survey_closes_at: surveyClosesAt || null })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updatePeriod(id, fields) {
  const { error } = await supabase.from('academic_periods').update(fields).eq('id', id)
  if (error) throw error
}

/* Activa un periodo y desactiva el otro del mismo tipo */
export async function activatePeriod(period) {
  const { error: e1 } = await supabase
    .from('academic_periods')
    .update({ is_active: false })
    .eq('is_active', true)   // solo un periodo activo en total (verano o regular)
  if (e1) throw e1
  await updatePeriod(period.id, { is_active: true })
}

export async function setPeriodState(periodId, state, comment = null) {
  const { error } = await supabase.rpc('set_period_state', {
    p_period_id: periodId, p_state: state, p_comment: comment
  })
  if (error) throw error
}

/* Verano: todos los cursos elegidos se abren, así que se salta el plazo para cambiar de curso */
export async function openPaymentDirect(periodId) {
  const { error } = await supabase.rpc('open_summer_payment_direct', { p_period_id: periodId })
  if (error) throw error
}

/* Cierra el sondeo 2. Con `minutes`, y si algún curso elegido no se abre, empieza en ese momento el plazo para cambiar */
export async function closeRound2(periodId, minutes = null) {
  const { error } = await supabase.rpc('close_summer_round2', { p_period_id: periodId, p_minutes: minutes })
  if (error) throw error
}

/* En verano la base no deja publicar si falta el horario final de algún curso */
export async function publishSchedule(periodId, note = null) {
  const { data, error } = await supabase.rpc('publish_schedule', { p_period_id: periodId, p_note: note })
  if (error) throw error
  return data
}

/* Etapas por las que pasó el periodo, de la primera a la última */
export async function getPeriodHistory(periodId) {
  const { data, error } = await supabase
    .from('period_state_history').select('to_state, created_at').eq('period_id', periodId).order('id')
  if (error) throw error
  return data ?? []
}

/* Copias guardadas al publicar, la última primero */
export async function listScheduleVersions(periodId) {
  const { data, error } = await supabase
    .from('schedule_versions').select('version, published_at').eq('period_id', periodId).order('version', { ascending: false })
  if (error) throw error
  return data ?? []
}

/* ---------- Verano: abrir (1 o 2 docentes) o descartar un curso ---------- */
export async function discardSummerCourse(periodId, courseId) {
  const { error } = await supabase.rpc('decide_summer_course', {
    p_period_id: periodId, p_course_id: courseId, p_open: false
  })
  if (error) throw error
}

/* Alumnos que tienen marcado el curso ahora, para compararlos con la carta */
export async function getCourseStudents(periodId, courseId) {
  const { data, error } = await supabase
    .from('summer_selections')
    .select('summer_surveys!inner (period_id, profiles (id, full_name, code))')
    .eq('course_id', courseId).eq('summer_surveys.period_id', periodId).is('withdrawn_at', null)
  if (error) throw error
  return (data ?? []).map(r => r.summer_surveys.profiles).sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'))
}

/* Marca o quita la carta de un curso abierto. `studentIds`: los que el admin comparó; si la lista cambió, la base lo rechaza */
export async function setSummerLetter(periodId, courseId, hasLetter, studentIds = null) {
  const { error } = await supabase.rpc('set_summer_letter', {
    p_period_id: periodId, p_course_id: courseId, p_has_letter: hasLetter, p_students: studentIds
  })
  if (error) throw error
}

/* Alumnos que eligieron un curso que ya tenía carta y todavía no figuran en ella: [{ course_id, id, full_name, code }] */
export async function getUnsignedStudents(periodId) {
  const { data, error } = await supabase
    .from('summer_selections')
    .select('course_id, summer_surveys!inner (period_id, profiles (id, full_name, code))')
    .eq('summer_surveys.period_id', periodId).eq('signature_pending', true).is('withdrawn_at', null)
  if (error) throw error
  return (data ?? []).map(r => ({ course_id: r.course_id, ...r.summer_surveys.profiles }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'))
}

/* Llegó la carta completa con el alumno incluido: desde ahora cuenta en el curso y queda fijo */
export async function confirmSignature(periodId, courseId, studentId) {
  const { error } = await supabase.rpc('confirm_summer_signature', {
    p_period_id: periodId, p_course_id: courseId, p_student_id: studentId
  })
  if (error) throw error
}

/* Deshace un descarte: el curso vuelve a la lista de los alumnos, sin abrir */
export const restoreSummerCourse = (periodId, courseId) =>
  upsertSummerCourse(periodId, courseId, { status: 'en_sondeo' })

/* Cursos de los planes de ambas escuelas, una sola vez cada uno, para abrir o descartar aunque no tengan votos.
   Los que se separan por escuela salen como dos cursos, cada uno con su ciclo (school_cycle). */
export async function listSummerCatalog() {
  const { data, error } = await supabase.from('v_plan_courses').select('course_id, course_code, course_name, cycle').eq('split_by_school', false).order('course_name')
  if (error) throw error
  return [...new Map((data ?? []).map(c => [c.course_id, { ...c, school_cycle: c.course_name.includes(' · ') ? c.cycle : null }])).values()]
}

/* Qué cursos se abrirían si se aplica ahora la decisión final, y por qué */
export async function getFinalPreview(periodId) {
  const { data, error } = await supabase.rpc('summer_final_preview', { p_period_id: periodId })
  if (error) throw error
  return data ?? []
}

/* Después de la decisión final: alumnos de cursos que no se abrieron y qué respondió cada uno */
export async function getChangeAnswers(periodId) {
  const { data, error } = await supabase.rpc('summer_change_answers', { p_period_id: periodId })
  if (error) throw error
  return data ?? []
}

/* Abre el curso con un grupo por docente propuesto (1 o 2; puede repetirse), en el orden de `teacherNames`. */
export async function openSummerCourse({ periodId, courseId, teacherNames, min = null, capacity = null }) {
  const { error } = await supabase.rpc('open_summer_course', {
    p_period_id: periodId, p_course_id: courseId, p_teachers: teacherNames.map(teacher_name => ({ teacher_name })), p_min: min, p_capacity: capacity
  })
  if (error) throw error
}

/* Quiénes dictaron cada curso en su último ciclo regular */
export async function getTeacherHistory() {
  const { data, error } = await supabase.rpc('summer_teacher_history')
  if (error) throw error
  return data ?? []
}

/* Grupos abiertos del periodo, con su docente */
export async function getOpenSections(periodId) {
  const { data, error } = await supabase.from('sections')
    .select('course_id, code, teacher_name')
    .eq('period_id', periodId).eq('is_open', true).order('code')
  if (error) throw error
  return data ?? []
}

/* ---------- Verano: configuración por curso ---------- */
export async function upsertSummerCourse(periodId, courseId, fields) {
  const { error } = await supabase
    .from('summer_course_settings')
    .upsert({ period_id: periodId, course_id: courseId, ...fields })
  if (error) throw error
}

/* Verano: cursos abiertos sin horario compartido y cuántos ya lo tienen */
export async function getScheduleGaps(periodId) {
  const { data, error } = await supabase.rpc('summer_schedule_status', { p_period_id: periodId })
  if (error) throw error
  const rows = data ?? []
  const missing = rows.filter(r => r.status !== 'publicado')
  const without = new Set(missing.map(r => r.course_id))
  return { missing, missingCount: without.size, readyCount: new Set(rows.map(r => r.course_id)).size - without.size }
}

/* Antes de publicar: cursos sin horario final y cursos abiertos sin precio */
export async function getPublishReadiness(periodId) {
  const [pend, open] = await Promise.all([
    supabase.rpc('period_pending_teachers', { p_period_id: periodId }),
    supabase.from('v_summer_demand').select('course_id, course_name, price_total')
      .eq('period_id', periodId).eq('course_status', 'confirmado')
  ])
  if (pend.error) throw pend.error
  if (open.error) throw open.error
  const unpriced = open.data.filter(c => c.price_total == null)
  return {
    pending: pend.data ?? [], openCount: open.data.length,
    unpriced: unpriced.map(c => c.course_name), unpricedIds: unpriced.map(c => c.course_id)
  }
}

/* ---------- Confirmación final y orden de pago ---------- */
/* Una fila por alumno y curso. is_dropped: el curso se cerró. answer: sin_decidir | confirmo | descarto | no_decidio |
   no_corrigio (salió al cerrar las correcciones) | sin_confirmar (falta aprobar su firma) | sigue (aprobada) | no_respondio (salió al cerrar) | curso_cerrado */
export async function getPaymentList(periodId) {
  const [{ data, error }, checked] = await Promise.all([supabase.rpc('summer_payment_list', { p_period_id: periodId }), supabase.rpc('checked_names')])
  if (error ?? checked.error) throw error ?? checked.error
  // Nombres y apellidos por separado: los que ya se revisaron, o los que separa SICHA
  const names = new Map((checked.data ?? []).map(({ student_id, ...n }) => [student_id, n]))
  return (data ?? []).map(r => ({ ...r, ...(names.get(r.student_id) ?? splitName(r.student_name, r.email)) }))
}

/* Datos de la orden de pago que ya ven los alumnos: student_id → { document_number, address, phone, bank } */
export async function getOrderData(periodId) {
  const { data, error } = await supabase.rpc('summer_order_data_list', { p_period_id: periodId })
  if (error) throw error
  return new Map((data ?? []).map(r => [r.student_id, r]))
}
/* Reemplaza lo guardado; avisa a quien recibe datos nuevos o distintos */
export async function saveOrderData(periodId, rows) {
  const { error } = await supabase.rpc('save_summer_order_data', { p_period_id: periodId, p_rows: rows })
  if (error) throw error
}
/* Alumnos que hoy recibirían un aviso por Telegram: Set de student_id */
export async function getTelegramStudents() {
  const { data, error } = await supabase.rpc('telegram_reachable_students')
  if (error) throw error
  return new Set((data ?? []).map(r => r.student_id))
}
/* Último aviso por Telegram de cada tipo: kind ('falta' | 'corregir') → { sent_at, delivered, failed, waiting } */
export async function getFormNotices(periodId) {
  const { data, error } = await supabase.rpc('summer_form_notices', { p_period_id: periodId })
  if (error) throw error
  return new Map((data ?? []).map(r => [r.kind, r]))
}
/* Campanita a todos y Telegram a los conectados. rows: [{ student_id, detail }] */
export async function notifyForm(periodId, kind, rows) {
  const { error } = await supabase.rpc('notify_summer_form', { p_period_id: periodId, p_kind: kind, p_rows: rows })
  if (error) throw error
}
export async function clearOrderData(periodId) {
  const { error } = await supabase.rpc('clear_summer_order_data', { p_period_id: periodId })
  if (error) throw error
}

/* A los alumnos que siguen les aparece el enlace del formulario */
export async function openPaymentForm(periodId) {
  const { error } = await supabase.rpc('open_summer_form', { p_period_id: periodId })
  if (error) throw error
}

/* Salen quienes no enviaron el formulario o no lo corrigieron (outIds) y se cierran los cursos bajo su mínimo sin carta */
export async function closeCorrections(periodId, outIds) {
  const { error } = await supabase.rpc('close_summer_corrections', { p_period_id: periodId, p_out: outIds })
  if (error) throw error
}

/* La firma vale para todos los cursos del alumno. Varias a la vez, según el Excel revisado: o se aplican todas o ninguna */
export async function approveSignatures(periodId, approved, removed) {
  const { error } = await supabase.rpc('apply_summer_signatures', {
    p_period_id: periodId, p_approved: approved, p_removed: removed
  })
  if (error) throw error
}

/* Quien no tiene su firma aprobada sale, los cursos bajo su mínimo se cierran y el precio queda fijo */
export async function closePayment(periodId) {
  const { error } = await supabase.rpc('close_summer_payment', { p_period_id: periodId })
  if (error) throw error
}
