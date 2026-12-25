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

/* Nombres de docentes tal como aparecen en los horarios, para vincularlos a una cuenta */
export async function listTeacherNames() {
  const { data, error } = await supabase
    .from('sections')
    .select('teacher_name, teacher_id')
    .not('teacher_name', 'is', null)
  if (error) throw error
  const map = new Map()
  for (const r of data ?? []) {
    const cur = map.get(r.teacher_name) ?? { teacher_name: r.teacher_name, teacher_id: null }
    if (r.teacher_id) cur.teacher_id = r.teacher_id
    map.set(r.teacher_name, cur)
  }
  return [...map.values()].sort((a, b) => a.teacher_name.localeCompare(b.teacher_name))
}

export async function linkTeacherName(teacherName, teacherId) {
  const { data, error } = await supabase.rpc('link_teacher_name', {
    p_teacher_name: teacherName,
    p_teacher_id: teacherId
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

export async function publishSchedule(periodId, note = null) {
  const { data, error } = await supabase.rpc('publish_schedule', { p_period_id: periodId, p_note: note })
  if (error) throw error
  return data
}

/* ---------- Verano: abrir (un docente por sección) o descartar un curso ---------- */
export async function discardSummerCourse(periodId, courseId) {
  const { error } = await supabase.rpc('decide_summer_course', {
    p_period_id: periodId, p_course_id: courseId, p_open: false
  })
  if (error) throw error
}

/* Abre el curso con una sección por docente (A, B…), en el orden de `teachers`:
   { teacher_id } si tiene cuenta, { teacher_name } si solo figura en el horario. */
export async function openSummerCourse({ periodId, courseId, teachers, min = null, capacity = null }) {
  const { error } = await supabase.rpc('open_summer_course', {
    p_period_id: periodId, p_course_id: courseId, p_teachers: teachers, p_min: min, p_capacity: capacity
  })
  if (error) throw error
}

/* Quién dictó cada curso en el último ciclo regular, por sección */
export async function getTeacherHistory() {
  const { data, error } = await supabase.rpc('summer_teacher_history')
  if (error) throw error
  return data ?? []
}

/* Secciones abiertas del periodo, con su docente */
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

/* Antes de publicar: docentes que aún no envían su horario final y secciones sin docente vinculado */
export async function getPublishReadiness(periodId) {
  const [pend, unl] = await Promise.all([
    supabase.rpc('period_pending_teachers', { p_period_id: periodId }),
    supabase.rpc('period_unlinked_sections', { p_period_id: periodId })
  ])
  if (pend.error) throw pend.error
  if (unl.error) throw unl.error
  return { pending: pend.data ?? [], unlinked: unl.data ?? 0 }
}
