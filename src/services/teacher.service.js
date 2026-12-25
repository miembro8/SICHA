import { supabase } from './supabase'
import { getActivePeriod } from './periods.service'
import { PROPOSAL_STATUS } from './statusMaps'
import { dayName, dayNumber, hhmm } from '../shared/schedule/days'

/* El docente trabaja sobre el ciclo regular activo; si no hay, sobre el de verano.
   En verano no hay solicitudes de cambio ni horario de partida: lo arma desde cero. */
export async function getTeacherPeriod() {
  return (await getActivePeriod('regular')) ?? (await getActivePeriod('verano'))
}

/* ---------- Mis cursos (secciones vinculadas a mi cuenta) ---------- */
export async function getMyOfferings(periodId, teacherId) {
  const { data, error } = await supabase
    .from('v_published_sections')
    .select('section_id, section_code, course_id, course_code, course_name, cycle')
    .eq('period_id', periodId)
    .eq('teacher_id', teacherId)
    .order('course_code')
  if (error) throw error
  const byCourse = new Map()
  for (const s of data ?? []) {
    if (!byCourse.has(s.course_id)) {
      byCourse.set(s.course_id, {
        offering_id: s.course_id,
        course_id: s.course_id,
        course_code: s.course_code,
        course_name: s.course_name,
        cycle: s.cycle,
        sections: []
      })
    }
    byCourse.get(s.course_id).sections.push({ id: s.section_id, code: s.section_code })
  }
  return [...byCourse.values()]
}

/* ---------- Propuestas ---------- */
const mapStatus = p => ({ ...p, db_status: p.status, status: PROPOSAL_STATUS[p.status] ?? p.status })

export async function getMyProposals(periodId, teacherId) {
  const { data, error } = await supabase
    .from('schedule_proposals')
    .select('id, status, version, submitted_at, resolved_at, created_at, proposal_slots (section_id)')
    .eq('period_id', periodId)
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(p => ({
    ...mapStatus(p),
    proposal_sections: [...new Set(p.proposal_slots.map(s => s.section_id))].map(section_id => ({ section_id }))
  }))
}

export async function getProposalDetail(proposalId) {
  const { data, error } = await supabase
    .from('schedule_proposals')
    .select(`
      id, period_id, teacher_id, status, version, submitted_at, resolved_at, shared_at, returned_at,
      proposal_slots (
        id, section_id, day_of_week, start_time, end_time, category, classroom_id,
        classrooms (id, name, type)
      )
    `)
    .eq('id', proposalId)
    .single()
  if (error) throw error

  // Secciones: las del docente en el periodo + las que ya tengan bloques
  const slotSectionIds = [...new Set(data.proposal_slots.map(s => s.section_id))]
  const { data: secs, error: e2 } = await supabase
    .from('sections')
    .select('id, code, teacher_id, is_open, courses (id, code, name)')
    .eq('period_id', data.period_id)
    .or(`teacher_id.eq.${data.teacher_id}${slotSectionIds.length ? `,id.in.(${slotSectionIds.join(',')})` : ''}`)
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

export async function createDraft({ periodId }) {
  const { data, error } = await supabase.rpc('create_proposal_draft', { p_period_id: periodId })
  if (error) throw error
  return data
}

export async function replaceProposalSlots(proposalId, slots) {
  const { error } = await supabase.rpc('replace_proposal_slots', {
    p_proposal_id: proposalId,
    p_slots: slots.map(s => ({
      section_id:   s.section_id,
      day_of_week:  dayNumber(s.day_of_week),
      start_time:   s.start_time,
      end_time:     s.end_time,
      category:     s.category,
      classroom_id: s.classroom_id || null
    }))
  })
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
export async function getMySuggestionGroups(periodId, teacherId) {
  let q = supabase
    .from('v_change_demand')
    .select('*')
    .eq('period_id', periodId)
    .order('section_id')
    .order('rank')
  if (teacherId) q = q.eq('teacher_id', teacherId)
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

export async function resolveSuggestionGroup(key, status, comment = null) {
  const { data, error } = await supabase.rpc('resolve_change_group', {
    p_proposal_key: key,
    p_status: status === 'accepted' ? 'aprobada' : status === 'rejected' ? 'rechazada' : status,
    p_comment: comment
  })
  if (error) throw error
  return data
}

/* ---------- Horario del periodo anterior (referencia) ---------- */
export async function getReferenceSchedules(teacherId, currentPeriodId) {
  const { data, error } = await supabase
    .from('v_schedule')
    .select('period_id, period_code, course_code, course_name, section_code, day_of_week, start_time, end_time, category, classroom_name')
    .eq('teacher_id', teacherId)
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

/* Verano: cursos que no se abren y el motivo, dicho para el docente */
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
