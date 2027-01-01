import { supabase } from './supabase'
import { getActivePeriod } from './periods.service'
import { PROPOSAL_STATUS } from './statusMaps'
import { dayName, dayNumber, hhmm } from '../shared/schedule/days'

/* La secretaría trabaja sobre el periodo activo (solo hay uno): regular o verano.
   El horario se arma por docente, porque nadie puede estar en dos lugares a la vez. */
export async function getSchedulePeriod() {
  return (await getActivePeriod('regular')) ?? (await getActivePeriod('verano'))
}

const mapStatus = p => ({ ...p, db_status: p.status, status: PROPOSAL_STATUS[p.status] ?? p.status })
const slotText = s => `${dayName(s.day_of_week).slice(0, 3)} ${hhmm(s.start_time)}–${hhmm(s.end_time)}`
const byTime = (a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time)

/* Situación del horario de una sección, a partir del último horario de su docente */
function sectionStage(section, proposal, isSummer) {
  const mine = (proposal?.proposal_slots ?? []).filter(s => s.section_id === section.section_id)
  if (!proposal) return { stage: isSummer ? 'empty' : 'reference', slots: section.slots }
  // Verano: si al docente se le abre otro curso, la secretaría completa solo ese
  if (proposal.status === 'aprobada') return mine.length ? { stage: 'final', slots: mine } : { stage: isSummer ? 'empty' : 'left_out', slots: [] }
  if (proposal.returned_at && !proposal.shared_at) return { stage: 'returned', slots: mine }
  if (!mine.length) return { stage: 'empty', slots: [] }
  return { stage: proposal.shared_at ? 'shared' : 'draft', slots: mine }
}

/* Cursos abiertos del periodo con su docente, su horario y en qué va */
export async function getScheduleBoard(period) {
  const [secs, props] = await Promise.all([
    supabase.from('v_published_sections')
      .select('section_id, section_code, course_id, course_code, course_name, cycle, teacher_name, school_code, slots')
      .eq('period_id', period.id).order('course_name').order('section_code'),
    supabase.from('schedule_proposals')
      .select('id, teacher_name, status, version, shared_at, returned_at, proposal_slots (section_id, day_of_week, start_time, end_time, classrooms (name))')
      .eq('period_id', period.id).order('version')
  ])
  if (secs.error) throw secs.error
  if (props.error) throw props.error
  const latest = new Map((props.data ?? []).map(p => [p.teacher_name, p]))
  const isSummer = period.type === 'verano'
  const rows = secs.data ?? []
  return rows.map(s => {
    const { stage, slots } = sectionStage(s, latest.get(s.teacher_name), isSummer)
    const siblings = rows.filter(x => x.course_id === s.course_id)
    return {
      ...s, stage,
      // Verano: sin letra; dos grupos del mismo curso se distinguen como «Grupo 1» y «Grupo 2»
      section_code: isSummer ? null : s.section_code,
      group_label: isSummer && siblings.length > 1 ? `Grupo ${siblings.indexOf(s) + 1}` : null,
      slots: slots.map(x => ({ day_of_week: x.day_of_week, start_time: hhmm(x.start_time), end_time: hhmm(x.end_time), classroom_name: x.classrooms?.name ?? x.classroom_name ?? null })),
      schedule_text: [...slots].sort(byTime).map(slotText).join(', ')
    }
  })
}

/* Verano: escuela y ciclo de cada curso → Map course_id → [{ school, cycle }] */
export async function getCoursePlans(courseIds) {
  const { data, error } = await supabase.from('v_plan_courses').select('course_id, school_code, cycle').in('course_id', [...new Set(courseIds)])
  if (error) throw error
  const map = new Map()
  for (const r of data ?? []) map.set(r.course_id, [...(map.get(r.course_id) ?? []), { school: r.school_code, cycle: r.cycle }])
  return map
}

/* Verano: cursos del mismo ciclo o con alumnos en común → Map 'a|b' → { cycle, students } */
export async function getCoursePairs(periodId) {
  const { data, error } = await supabase.rpc('summer_course_pairs', { p_period_id: periodId })
  if (error) throw error
  return new Map((data ?? []).map(r => [`${r.course_a}|${r.course_b}`, r]))
}

/* ---------- Horario de un docente ---------- */
export async function openSchedule(periodId, teacherName) {
  const { data, error } = await supabase.rpc('open_schedule', { p_period_id: periodId, p_teacher_name: teacherName })
  if (error) throw error
  return data
}

/* Lo que el administrador pidió corregir la última vez que devolvió el horario */
export async function getReturnComment(proposalId) {
  const { data, error } = await supabase.from('approval_log').select('comment')
    .eq('proposal_id', proposalId).eq('action', 'devolver').order('id', { ascending: false }).limit(1)
  if (error) throw error
  return data?.[0]?.comment ?? null
}

export async function getProposalDetail(proposalId) {
  const { data, error } = await supabase
    .from('schedule_proposals')
    .select(`
      id, period_id, teacher_name, status, version, submitted_at, resolved_at, shared_at, returned_at,
      proposal_slots (
        id, section_id, day_of_week, start_time, end_time, category, classroom_id, teacher_name,
        classrooms (id, name, type)
      )
    `)
    .eq('id', proposalId)
    .single()
  if (error) throw error

  // Secciones del docente en el periodo
  const { data: secs, error: e2 } = await supabase
    .from('sections')
    .select('id, code, is_open, courses (id, code, name)')
    .eq('period_id', data.period_id)
    .eq('teacher_name', data.teacher_name)
    .order('code')
  if (e2) throw e2

  return {
    ...mapStatus(data),
    proposal_sections: (secs ?? []).map(s => ({
      section_id: s.id,
      sections: { id: s.id, code: s.code, is_open: s.is_open, course_offerings: { course_id: s.courses.id, courses: s.courses } }
    })),
    proposal_slots: data.proposal_slots.map(s => ({
      ...s,
      day_of_week: dayName(s.day_of_week),
      start_time: hhmm(s.start_time),
      end_time: hhmm(s.end_time)
    }))
  }
}

const slotPayload = slots => slots.map(s => ({
  section_id:   s.section_id,
  day_of_week:  dayNumber(s.day_of_week),
  start_time:   s.start_time,
  end_time:     s.end_time,
  category:     s.category,
  classroom_id: s.classroom_id || null,
  teacher_name: s.teacher_name || null
}))

export async function replaceProposalSlots(proposalId, slots) {
  const { error } = await supabase.rpc('replace_proposal_slots', { p_proposal_id: proposalId, p_slots: slotPayload(slots) })
  if (error) throw error
}

export async function submitProposal(proposalId) {
  const { error } = await supabase.rpc('transition_proposal', {
    p_proposal_id: proposalId,
    p_action: 'enviar',
    p_comment: null
  })
  if (error) throw error
}

/* Cruces de la propuesta con el resto del horario (aula o docente ocupado) */
export async function checkProposal(proposalId) {
  const { data, error } = await supabase.rpc('check_proposal', { p_proposal_id: proposalId })
  if (error) throw error
  return (data ?? []).map(c => ({ ...c, day_of_week: dayName(c.day_of_week) }))
}

/* ---------- Solicitudes de cambio (agrupadas) ---------- */
export async function getRequestGroups(periodId, teacherName = null) {
  let q = supabase
    .from('v_change_demand')
    .select('*')
    .eq('period_id', periodId)
    .order('section_id')
    .order('rank')
  if (teacherName) q = q.eq('teacher_name', teacherName)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []).map(g => ({
    ...g,
    dedupe_hash:   g.proposal_key,
    type:          g.request_type,
    demand_count:  g.supporters,
    sample_reason: g.reasons?.[0] ?? null,
    proposed_day:  g.proposed_day ? dayName(g.proposed_day) : null,
    proposed_start: hhmm(g.proposed_start),
    proposed_end:   hhmm(g.proposed_end),
    from_day:   g.from_slot?.day ? dayName(g.from_slot.day) : null,
    from_start: hhmm(g.from_slot?.start),
    from_end:   hhmm(g.from_slot?.end),
    accepted_text: g.accepted_slot?.day
      ? `${dayName(g.accepted_slot.day)} ${hhmm(g.accepted_slot.start)}–${hhmm(g.accepted_slot.end)}`
      : null
  }))
}

export async function resolveRequestGroup(key, status, comment = null) {
  const { data, error } = await supabase.rpc('resolve_change_group', {
    p_proposal_key: key,
    p_status: status === 'accepted' ? 'aprobada' : status === 'rejected' ? 'rechazada' : status,
    p_comment: comment
  })
  if (error) throw error
  return data
}

/* ---------- Horario del periodo anterior (referencia) ---------- */
export async function getReferenceSchedules(teacherName, currentPeriodId) {
  const { data, error } = await supabase
    .from('v_schedule')
    .select('period_id, period_code, course_code, course_name, section_code, day_of_week, start_time, end_time, category, classroom_name')
    .eq('teacher_name', teacherName)
    .eq('period_type', 'regular')
    .neq('period_id', currentPeriodId)
    .order('period_code', { ascending: false })
    .order('day_of_week')
    .order('start_time')
  if (error) throw error
  const rows = data ?? []
  const last = rows[0]?.period_code
  return rows
    .filter(r => r.period_code === last)
    .map((r, i) => ({ ...r, id: i, class_code: r.section_code, day_of_week: dayName(r.day_of_week), start_time: hhmm(r.start_time), end_time: hhmm(r.end_time) }))
}

/* ---------- Aulas ---------- */
export async function getClassrooms() {
  const { data, error } = await supabase
    .from('classrooms')
    .select('id, name, capacity, type')
    .eq('is_active', true)
    .order('name')
  if (error) throw error
  return data ?? []
}

/* ---------- Verano: compartir con alumnos y reglas ---------- */
export async function shareSummerProposal(proposalId) {
  const { error } = await supabase.rpc('share_summer_proposal', { p_proposal_id: proposalId })
  if (error) throw error
}

/* Verano: agrega y comparte solo los cursos que faltan. Los que los alumnos ya ven no se tocan */
export async function completeSummerSchedule(proposalId, slots) {
  const { error } = await supabase.rpc('complete_summer_schedule', { p_proposal_id: proposalId, p_slots: slotPayload(slots) })
  if (error) throw error
}

/* Reglas generales (bloquean) y avisos (solo informan) de una propuesta de verano */
export async function checkSummerProposal(proposalId) {
  const { data, error } = await supabase.rpc('summer_check_proposal', { p_proposal_id: proposalId })
  if (error) throw error
  return (data ?? []).map(c => ({
    ...c, day_of_week: dayName(c.day_of_week), start_time: hhmm(c.start_time), end_time: hhmm(c.end_time)
  }))
}

/* Verano: revisa un bloque antes de agregarlo. 'regla' impide agregarlo; lo demás solo advierte */
export async function checkSummerSlot(proposalId, slot) {
  const { data, error } = await supabase.rpc('summer_check_slot', {
    p_proposal_id: proposalId, p_section_id: slot.section_id, p_day: dayNumber(slot.day_of_week),
    p_start: slot.start_time, p_end: slot.end_time, p_classroom_id: slot.classroom_id
  })
  if (error) throw error
  return data ?? []
}

/* Verano: cursos que no se abren y el motivo, dicho para la secretaría */
export async function getDiscardedSummerCourses(periodId) {
  const { data, error } = await supabase
    .from('summer_course_settings')
    .select('course_id, note, courses (code, name)')
    .eq('period_id', periodId)
    .eq('status', 'descartado')
  if (error) throw error
  return (data ?? []).map(r => {
    const count = r.note?.match(/\((\d+) de (\d+)\)/)      // nota que deja la decisión final
    return {
      course_id: r.course_id, course_code: r.courses.code, course_name: r.courses.name,
      reason: count
        ? `En el sondeo 2 quedaron ${count[1]} de los ${count[2]} alumnos que hacían falta.`
        : 'El administrador decidió no abrirlo.'
    }
  })
}
