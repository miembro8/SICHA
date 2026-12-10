import { supabase } from './supabase'

const BUCKET = 'exams'
const SIGNED_URL_TTL = 60 * 30  // 30 min

export async function getExamPeriods() {
  const { data, error } = await supabase
    .from('exam_bank')
    .select('period_code')
    .order('period_code', { ascending: false })
  if (error) throw error
  return [...new Set((data ?? []).map(r => r.period_code))]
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
    .select('id, code, name')
    .eq('is_active', true)
    .order('code')
  if (error) throw error
  return data ?? []
}

export async function searchExams({ periodCode, examType, courseId } = {}) {
  let q = supabase
    .from('exam_bank')
    .select(`
      id, period_code, course_id, exam_type, file_path, file_name, mime_type,
      courses (code, name),
      exam_types (label, sort_order)
    `)
    .order('period_code', { ascending: false })

  if (periodCode) q = q.eq('period_code', periodCode)
  if (examType)   q = q.eq('exam_type', examType)
  if (courseId)   q = q.eq('course_id', courseId)

  const { data, error } = await q
  if (error) throw error
  return (data ?? [])
    .map(r => ({
      ...r,
      course_code:     r.courses?.code,
      course_name:     r.courses?.name,
      exam_type_label: r.exam_types?.label ?? r.exam_type,
      sort_order:      r.exam_types?.sort_order ?? 0
    }))
    .sort((a, b) =>
      b.period_code.localeCompare(a.period_code) ||
      (a.course_code ?? '').localeCompare(b.course_code ?? '') ||
      a.sort_order - b.sort_order)
}

export async function getExamSignedUrl(filePath) {
  const { data, error } = await supabase
    .storage
    .from(BUCKET)
    .createSignedUrl(filePath, SIGNED_URL_TTL)
  if (error) throw error
  return data.signedUrl
}
