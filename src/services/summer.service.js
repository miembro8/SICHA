import { supabase } from './supabase'
import { getActivePeriod } from './periods.service'

export const getActiveSummerPeriod = () => getActivePeriod('verano')

/* Créditos oficiales (cargados del Excel) */
export async function getStudentCreditsRecord(studentCode) {
  if (!studentCode) return null
  const { data, error } = await supabase
    .from('student_records')
    .select('total_credits_approved, last_period_code')
    .eq('student_code', studentCode)
    .maybeSingle()
  if (error) throw error
  return data
}

/* Contexto académico: créditos, ciclo relativo, deuda */
export async function getMyAcademicContext(periodId) {
  const { data, error } = await supabase.rpc('my_academic_context', { p_period_id: periodId ?? null })
  if (error) throw error
  return data?.[0] ?? null
}

/* Cursos que el alumno puede llevar según su ciclo relativo */
export async function getCoursesForStudent({ periodId } = {}) {
  const { data, error } = await supabase.rpc('my_eligible_courses', { p_period_id: periodId ?? null })
  if (error) throw error
  return (data ?? []).map(row => ({
    course_id:     row.course_id,
    course_code:   row.course_code,
    course_name:   row.course_name,
    credits:       row.credits,
    cycle_in_plan: row.cycle,
    course_type:   row.course_type,
    prerequisites: (row.prerequisites ?? []).map(p => ({
      prerequisite_id:   p.id,
      prerequisite_code: p.code,
      prerequisite_name: p.name
    }))
  }))
}

/* Sondeo guardado, en el formato de la interfaz */
export async function getSurvey(studentId, periodId) {
  const { data, error } = await supabase
    .from('summer_surveys')
    .select(`
      id, declared_recent_credits, submitted_at,
      summer_selections (
        id, course_id, priority, has_failed, failed_count,
        courses!summer_selections_course_id_fkey (id, code, name, credits),
        summer_selection_prereqs (
          prerequisite_id, declared_approved,
          prerequisite:courses!summer_selection_prereqs_prerequisite_id_fkey (id, code, name)
        )
      )
    `)
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    id: data.id,
    credits_approved: data.declared_recent_credits,
    submitted_at: data.submitted_at,
    survey_courses: [...(data.summer_selections ?? [])]
      .sort((a, b) => a.priority - b.priority)
      .map(s => ({
        id: s.id,
        course_id: s.course_id,
        position: s.priority,
        has_failed: s.has_failed,
        failed_count: s.failed_count,
        courses: s.courses,
        survey_course_prerequisites: s.summer_selection_prereqs ?? []
      }))
  }
}

/* Guarda solo los créditos declarados (sin cursos todavía) */
export async function saveSurveyCredits(periodId, credits) {
  const { error } = await supabase.rpc('submit_summer_survey', {
    p_period_id: periodId,
    p_declared_recent_credits: credits,
    p_courses: null   // null = solo créditos; no toca los cursos ya elegidos
  })
  if (error) throw error
}

export async function submitSurvey({ periodId, credits, courses }) {
  const { data, error } = await supabase.rpc('submit_summer_survey', {
    p_period_id: periodId,
    p_declared_recent_credits: credits,
    p_courses: courses.map(c => ({
      course_id:     c.course_id,
      priority:      c.position,
      has_failed:    c.has_failed,
      failed_count:  c.failed_count,
      prerequisites: c.prerequisites
    }))
  })
  if (error) throw error
  return data
}

export async function removeSurveyCourse(periodId, courseId) {
  const { error } = await supabase.rpc('remove_summer_selection', {
    p_period_id: periodId,
    p_course_id: courseId
  })
  if (error) throw error
}

/* Cursos del plan de estudios vigente de una escuela (para filtrar la demanda) */
export async function getPlanCourseIds(schoolId) {
  const { data, error } = await supabase
    .from('v_plan_courses')
    .select('course_id')
    .eq('school_id', schoolId)
  if (error) throw error
  return new Set((data ?? []).map(r => r.course_id))
}

/* Demanda en vivo (cuenta pública, sin datos personales) */
export async function getDemand(periodId) {
  const { data, error } = await supabase
    .from('v_summer_demand')
    .select('*')
    .eq('period_id', periodId)
    .order('interested', { ascending: false })
  if (error) throw error
  return (data ?? []).map(r => ({
    ...r,
    code: r.course_code,
    name: r.course_name,
    interested_count: r.interested,
    threshold: r.min_interested,
    is_low: r.interested < r.min_interested,
    sections_projected: r.projected_sections,
    is_full: false
  }))
}

/* Cursos que se abrirán */
export async function getConfirmedCourses(periodId) {
  const { data, error } = await supabase
    .from('summer_course_settings')
    .select('course_id, sections_opened, updated_at, courses (id, code, name, credits)')
    .eq('period_id', periodId)
    .eq('status', 'confirmado')
    .order('updated_at')
  if (error) throw error
  return (data ?? []).map(r => ({
    id: r.course_id,
    course_id: r.course_id,
    sections_count: r.sections_opened ?? 1,
    courses: r.courses
  }))
}

/* Respuestas del sondeo por día (para la curva del admin) */
export async function getSurveyTimeline(periodId) {
  const { data, error } = await supabase
    .from('summer_surveys')
    .select('submitted_at')
    .eq('period_id', periodId)
    .order('submitted_at')
  if (error) throw error
  const byDay = new Map()
  for (const r of data ?? []) {
    const k = String(r.submitted_at).slice(0, 10)
    byDay.set(k, (byDay.get(k) ?? 0) + 1)
  }
  let acc = 0
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, n]) => {
    acc += n
    const [, m, d] = day.split('-')
    return { label: `${d}/${m}`, value: acc, daily: n }
  })
}
