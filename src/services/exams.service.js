import { supabase } from './supabase'

const BUCKET = 'exams'
const SIGNED_URL_TTL = 60 * 30  // 30 min

export async function getExamPeriods() {
  const { data, error } = await supabase
    .from('v_exam_periods')
    .select('period_code')
  if (error) throw error
  return (data ?? []).map(r => r.period_code)
}

export async function getExamTypes() {
  const { data, error } = await supabase
    .from('exam_types')
    .select('code, label, sort_order')
    .order('sort_order')
  if (error) throw error
  return data ?? []
}

export async function getExamCourses() {
  const { data, error } = await supabase
    .from('courses')
    .select('id, code, name, cycle')
    .eq('is_active', true)
    .order('cycle')
    .order('code')
  if (error) throw error
  return data ?? []
}

export async function searchExams({ periodCode, examType, courseId } = {}) {
  let q = supabase
    .from('v_exam_bank')
    .select('*')
    .order('period_code', { ascending: false })
    .order('course_code')
    .order('sort_order')

  if (periodCode) q = q.eq('period_code', periodCode)
  if (examType)   q = q.eq('exam_type', examType)
  if (courseId)   q = q.eq('course_id', courseId)

  const { data, error } = await q
  if (error) throw error
  return data ?? []
}

export async function getExamSignedUrl(filePath) {
  const { data, error } = await supabase
    .storage
    .from(BUCKET)
    .createSignedUrl(filePath, SIGNED_URL_TTL)
  if (error) throw error
  return data.signedUrl
}
