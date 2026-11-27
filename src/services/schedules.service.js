import { supabase } from './supabase'

export async function getPublishedSections(periodId) {
  const { data, error } = await supabase
    .from('v_published_sections')
    .select('*')
    .eq('period_id', periodId)
    .order('course_code')
    .order('section_code')
  if (error) throw error
  return data ?? []
}

export async function getSavedSchedule(studentId, periodId) {
  const { data, error } = await supabase
    .from('student_saved_schedules')
    .select(`
      id, is_default, created_at,
      student_saved_slots (section_id)
    `)
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const sectionIds = [...new Set(data.student_saved_slots.map(s => s.section_id))]
  return { id: data.id, createdAt: data.created_at, sectionIds }
}

export async function saveStudentSchedule(periodId, sectionIds) {
  const { data, error } = await supabase.rpc('save_student_schedule', {
    p_period_id: periodId,
    p_section_ids: sectionIds
  })
  if (error) throw error
  return data
}

export async function computeConflicts(sectionIds) {
  const { data, error } = await supabase.rpc('compute_schedule_conflicts', {
    p_section_ids: sectionIds
  })
  if (error) throw error
  return data?.[0] ?? null
}
