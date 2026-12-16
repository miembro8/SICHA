import { supabase } from './supabase'
import { dayName, hhmm } from '../shared/schedule/days'

/* Secciones (con sus bloques) de un periodo, en el formato de la interfaz */
export async function getPublishedSections(periodId) {
  const { data, error } = await supabase
    .from('v_published_sections')
    .select('*')
    .eq('period_id', periodId)
    .order('course_code')
    .order('section_code')
  if (error) throw error
  return (data ?? []).map(s => ({
    ...s,
    slots: (s.slots ?? []).map(sl => ({
      ...sl,
      day_of_week: dayName(sl.day_of_week),
      start_time:  hhmm(sl.start_time),
      end_time:    hhmm(sl.end_time)
    }))
  }))
}

/* Ciclo regular: solo cursos de la escuela del alumno (electivos desde 6.º ciclo)
   y, en cursos compartidos, solo las secciones de su escuela */
export async function getMyRegularSections(periodId) {
  const { data, error } = await supabase.rpc('my_regular_sections', { p_period_id: periodId })
  if (error) throw error
  return (data ?? []).map(s => ({
    ...s,
    slots: (s.slots ?? []).map(sl => ({
      ...sl,
      day_of_week: dayName(sl.day_of_week),
      start_time:  hhmm(sl.start_time),
      end_time:    hhmm(sl.end_time)
    }))
  }))
}

export async function getSavedSchedule(studentId, periodId) {
  const { data, error } = await supabase
    .from('saved_schedules')
    .select('id, is_default, created_at, updated_at, saved_schedule_sections (section_id)')
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .eq('is_default', true)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const sectionIds = [...new Set(data.saved_schedule_sections.map(s => s.section_id))]
  return { id: data.id, createdAt: data.updated_at ?? data.created_at, sectionIds }
}

export async function saveStudentSchedule(periodId, sectionIds) {
  const { data, error } = await supabase.rpc('save_student_schedule', {
    p_period_id: periodId,
    p_section_ids: sectionIds
  })
  if (error) throw error
  return data
}

/* Regla de dispersión: ciclos completos (k) y ventana k+1..k+3 */
export async function getMyDispersion(periodId) {
  const { data, error } = await supabase.rpc('my_dispersion', { p_period_id: periodId })
  if (error) throw error
  const d = Array.isArray(data) ? data[0] : data
  return d ? { completed: d.completed_cycle, from: d.window_from, to: d.window_to } : null
}
