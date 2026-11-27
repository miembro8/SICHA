import { supabase } from './supabase'

/* ============================================================
 *  PERIODO ACTIVO
 * ============================================================ */
export async function getActiveSummerPeriod() {
  const { data, error } = await supabase
    .from('academic_periods')
    .select('*')
    .eq('type', 'verano')
    .eq('is_active', true)
    .maybeSingle()
  if (error) throw error
  return data
}

/* ============================================================
 *  HISTORIAL ACADÉMICO
 * ============================================================ */
export async function hasAcademicRecord(studentId, periodCode) {
  const { data, error } = await supabase
    .from('student_academic_records')
    .select('id, credits_approved, gpa')
    .eq('student_id', studentId)
    .eq('period_code', periodCode)
    .maybeSingle()
  if (error) throw error
  return data
}

/* Registro base de créditos en student_credit_totals */
export async function getStudentCreditsRecord(studentCode) {
  if (!studentCode) return null
  const { data, error } = await supabase
    .from('student_credit_totals')
    .select('total_credits_approved, last_period_code, orden_merito')
    .eq('student_code', studentCode)
    .maybeSingle()
  if (error) throw error
  return data
}

/* ============================================================
 *  RANGOS DE PROMEDIO PONDERADO (usados en ciclo regular)
 * ============================================================ */
export async function getGpaRanges() {
  const { data, error } = await supabase
    .from('gpa_ranges')
    .select('code, label, min_gpa, max_gpa, max_credits')
    .order('min_gpa', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function getMyGpaRecord(studentCode, periodCode) {
  const { data, error } = await supabase
    .from('student_gpa')
    .select('range_code, period_code, reported_at')
    .eq('student_code', studentCode)
    .eq('period_code', periodCode)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getMaxCredits(studentCode) {
  const { data, error } = await supabase
    .rpc('get_max_credits', { p_student_code: studentCode })
  if (error) throw error
  return data ?? 15
}

/* ============================================================
 *  CURSOS Y PRERREQUISITOS
 * ============================================================ */
export async function getPrerequisites(schoolId, courseId) {
  const { data, error } = await supabase.rpc('get_prerequisites', {
    p_school_id: schoolId,
    p_course_id: courseId
  })
  if (error) throw error
  return data ?? []
}

export async function getCoursesForStudent({ schoolId, periodId } = {}) {
  if (!schoolId || !periodId) return []

  const { data, error } = await supabase.rpc('get_courses_for_student', {
    p_school_id: schoolId,
    p_period_id: periodId
  })
  if (error) throw error

  return (data ?? []).map(row => ({
    course_id:       row.course_id,
    course_code:     row.course_code,
    course_name:     row.course_name,
    credits:         row.credits,
    cycle_in_plan:   row.cycle_in_plan,
    course_type:     row.course_type,
    is_obligatory:   row.is_obligatory,
    is_elective:     row.is_elective,
    department_id:   row.department_id,
    department_name: row.department_name
  }))
}

/* ============================================================
 *  SONDEO
 * ============================================================ */
export async function getSurvey(studentId, periodId) {
  const { data, error } = await supabase
    .from('summer_surveys')
    .select(`
      id, credits_approved, submitted_at,
      survey_courses (
        id, course_id, position, has_failed, failed_count,
        courses (id, code, name, cycle),
        survey_course_prerequisites (
          id, prerequisite_id, declared_approved,
          prerequisite:prerequisite_id (id, code, name)
        )
      )
    `)
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function saveSurveyCredits(periodId, credits) {
  const { error } = await supabase.rpc('save_survey_credits', {
    p_period_id: periodId,
    p_credits: credits
  })
  if (error) throw error
}

export async function submitSurvey({ credits, courses }) {
  const { data, error } = await supabase.rpc('submit_summer_survey', {
    p_credits: credits,
    p_courses: courses
  })
  if (error) throw error
  return data
}

export async function removeSurveyCourse(periodId, courseId) {
  const { error } = await supabase.rpc('remove_survey_course', {
    p_period_id: periodId,
    p_course_id: courseId
  })
  if (error) throw error
}

/* ============================================================
 *  DEMANDA
 * ============================================================ */
export async function getDemand(periodId) {
  const { data, error } = await supabase
    .from('v_course_demand')
    .select('*')
    .eq('period_id', periodId)
    .order('interested_count', { ascending: false })
  if (error) throw error
  return data ?? []
}

/* ============================================================
 *  CURSOS CONFIRMADOS
 * ============================================================ */
export async function getConfirmedCourses(periodId) {
  const { data, error } = await supabase
    .from('summer_confirmed_courses')
    .select(`
      id, course_id, sections_count, confirmed_at,
      courses (id, code, name, cycle, credits, department_id)
    `)
    .eq('period_id', periodId)
    .order('confirmed_at')
  if (error) throw error
  return data ?? []
}

/* ============================================================
 *  PREMATRÍCULA
 * ============================================================ */
export async function getPreenrollment(studentId, periodId) {
  const { data, error } = await supabase
    .from('preenrollments')
    .select(`
      id, status, submitted_at,
      preenrollment_courses (
        id, course_id, position,
        courses (id, code, name, cycle)
      )
    `)
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function submitPreenrollment(courseIds) {
  const { data, error } = await supabase.rpc('submit_preenrollment', {
    p_courses: courseIds
  })
  if (error) throw error
  return data
}

/* ============================================================
 *  PRIORIDAD DE MATRÍCULA
 * ============================================================ */
export async function getMyPriority(studentId, periodId) {
  const { data, error } = await supabase
    .from('enrollment_priorities')
    .select('*')
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .maybeSingle()
  if (error) throw error
  return data
}

/* ============================================================
 *  CARGA HORARIA DISPONIBLE (prematrícula)
 * ============================================================ */
export async function getAvailableCourses(periodId, schoolCode) {
  let q = supabase
    .from('v_available_courses')
    .select('*')
    .order('cycle_in_plan')
    .order('course_code')
    .order('section_code')

  if (periodId)   q = q.eq('period_id', periodId)
  if (schoolCode) q = q.eq('school_code', schoolCode)

  const { data, error } = await q
  if (error) throw error
  return data ?? []
}
