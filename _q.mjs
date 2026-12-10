import { createClient } from '@supabase/supabase-js'
const sb = createClient(process.env.U, process.env.K)
const checks = {
  profiles: sb.from('profiles').select('*, schools (code, name)').limit(1),
  adminUsers: sb.from('profiles').select('id, email, full_name, code, role, is_active, school_id, department_id, created_at, schools (code)').limit(1),
  periods: sb.from('academic_periods').select('*').limit(1),
  pubSections: sb.from('v_published_sections').select('*').limit(1),
  saved: sb.from('saved_schedules').select('id, is_default, created_at, updated_at, saved_schedule_sections (section_id)').limit(1),
  exams: sb.from('exam_bank').select('id, period_code, course_id, exam_type, file_path, file_name, mime_type, courses (code, name), exam_types (label, sort_order)').limit(1),
  records: sb.from('student_records').select('total_credits_approved, last_period_code').limit(1),
  survey: sb.from('summer_surveys').select('id, declared_recent_credits, submitted_at, summer_selections (id, course_id, priority, has_failed, failed_count, courses (id, code, name, credits), summer_selection_prereqs (prerequisite_id, declared_approved, prerequisite:courses (id, code, name)))').limit(1),
  demand: sb.from('v_summer_demand').select('*').limit(1),
  confirmed: sb.from('summer_course_settings').select('course_id, sections_opened, updated_at, courses (id, code, name, credits)').limit(1),
  debtors: sb.from('debtors').select('concept, amount, currency').limit(1),
  myReqs: sb.from('change_requests').select('id, request_type, proposed_day, proposed_start, proposed_end, details, reason, status, reviewer_comment, created_at, sections (code, courses (code, name))').limit(1),
  myProps: sb.from('schedule_proposals').select('id, status, version, submitted_at, resolved_at, created_at, proposal_slots (section_id)').limit(1),
  propDetail: sb.from('schedule_proposals').select('id, period_id, teacher_id, status, version, submitted_at, resolved_at, proposal_slots (id, section_id, day_of_week, start_time, end_time, category, classroom_id, classrooms (id, name, type))').limit(1),
  secs: sb.from('sections').select('id, code, teacher_id, courses (id, code, name)').limit(1),
  queue: sb.from('schedule_proposals').select('id, teacher:profiles!schedule_proposals_teacher_id_fkey (full_name), departments (name), schools (name), proposal_slots (id, section_id)').limit(1),
  review: sb.from('schedule_proposals').select('id, status, version, submitted_at, resolved_at, teacher:profiles!schedule_proposals_teacher_id_fkey (full_name), departments (name), schools (name), proposal_slots (id, section_id, day_of_week, start_time, end_time, category, classroom_id, classrooms (id, name), sections (id, code, courses (id, code, name)))').limit(1),
  log: sb.from('approval_log').select('id, action, actor_role, from_status, to_status, comment, created_at, actor:profiles (full_name)').limit(1),
  changeDemand: sb.from('v_change_demand').select('*').limit(1),
  vsched: sb.from('v_schedule').select('period_id, period_code, course_code, course_name, section_code, day_of_week, start_time, end_time, category, classroom_name').limit(1),
  classrooms: sb.from('classrooms').select('id, name, capacity, type').limit(1),
  depts: sb.from('departments').select('id, code, name').limit(1),
  teacherNames: sb.from('sections').select('teacher_name, teacher_id').limit(1),
}
for (const [k, p] of Object.entries(checks)) {
  const { data, error } = await p
  console.log(k.padEnd(14), error ? 'ERROR ' + error.message : 'ok rows=' + data.length)
}
