import { supabase } from './supabase'

/* ---------- Usuarios ---------- */
export async function listUsers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, code, role, is_active, school_id, created_at, schools (code)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function setUserRole(userId, role, schoolId = null) {
  const { error } = await supabase.rpc('set_user_role', {
    p_user_id: userId,
    p_role: role,
    p_school_id: schoolId
  })
  if (error) throw error
}

export async function setUserActive(userId, active) {
  const { error } = await supabase.rpc('set_user_active', { p_user_id: userId, p_active: active })
  if (error) throw error
}

/* Registro de docentes: nombre del horario y cuenta vinculada (teacher_id null: sin cuenta) */
export async function listDocentes() {
  const { data, error } = await supabase
    .from('docentes')
    .select('id, full_name, profile_id')
    .order('full_name')
  if (error) throw error
  return (data ?? []).map(d => ({ id: d.id, teacher_name: d.full_name, teacher_id: d.profile_id }))
}

export async function linkTeacherName(teacherName, teacherId) {
  const { data, error } = await supabase.rpc('link_teacher_name', {
    p_teacher_name: teacherName,
    p_teacher_id: teacherId
  })
  if (error) throw error
  return data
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

/* `allowPending`: en verano, publicar aunque falten docentes por enviar su horario final */
export async function publishSchedule(periodId, note = null, allowPending = false) {
  const { data, error } = await supabase.rpc('publish_schedule', {
    p_period_id: periodId, p_note: note, p_allow_pending: allowPending
  })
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

/* Deshace un descarte: el curso vuelve a la lista de los alumnos, sin abrir */
export const restoreSummerCourse = (periodId, courseId) =>
  upsertSummerCourse(periodId, courseId, { status: 'en_sondeo' })

/* Cursos de los planes de ambas escuelas, una sola vez cada uno, para abrir o descartar aunque no tengan votos */
export async function listSummerCatalog() {
  const { data, error } = await supabase.from('v_plan_courses').select('course_id, course_code, course_name').order('course_name')
  if (error) throw error
  return [...new Map((data ?? []).map(c => [c.course_id, c])).values()]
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

/* Abre el curso con un grupo por docente propuesto (1 o 2; puede repetirse), en el orden de `teachers`:
   { teacher_name } si figura en el registro, { teacher_id } si es una cuenta que aún no figura. */
export async function openSummerCourse({ periodId, courseId, teachers, min = null, capacity = null }) {
  const { error } = await supabase.rpc('open_summer_course', {
    p_period_id: periodId, p_course_id: courseId, p_teachers: teachers, p_min: min, p_capacity: capacity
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
    .select('course_id, code, teacher_id, teacher_name')
    .eq('period_id', periodId).eq('is_open', true).order('code')
  if (error) throw error
  return data ?? []
}

/* Docentes para asignar cursos */
export async function listTeachers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role')
    .eq('role', 'teacher')
    .eq('is_active', true)
    .order('full_name')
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

/* Antes de publicar: docentes que aún no envían su horario final, secciones sin docente vinculado y cursos abiertos sin precio */
export async function getPublishReadiness(periodId) {
  const [pend, unl, unpriced] = await Promise.all([
    supabase.rpc('period_pending_teachers', { p_period_id: periodId }),
    supabase.rpc('period_unlinked_sections', { p_period_id: periodId }),
    supabase.from('v_summer_demand').select('course_name')
      .eq('period_id', periodId).eq('course_status', 'confirmado').is('price_total', null)
  ])
  if (pend.error) throw pend.error
  if (unl.error) throw unl.error
  if (unpriced.error) throw unpriced.error
  return { pending: pend.data ?? [], unlinked: unl.data ?? 0, unpriced: (unpriced.data ?? []).map(c => c.course_name) }
}
