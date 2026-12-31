import { supabase } from './supabase'
import { PROPOSAL_STATUS, LOG_ACTION } from './statusMaps'
import { dayName, hhmm } from '../shared/schedule/days'
import { prettyCourseName } from '../shared/courseName'

/* Verano: solo los bloques de cursos que siguen abiertos. Uno que no llegó a su mínimo ya no tiene horario */
function openCourses(slots) {
  const open = slots.filter(s => s.sections?.is_open)
  return {
    course_names: [...new Set(open.map(s => prettyCourseName(s.sections.courses?.name)))].join(', '),
    sections_count: new Set(open.map(s => s.section_id)).size, slots_count: open.length
  }
}

/* Horarios finales que la secretaría ya envió (solo el admin) */
export async function getMyQueue() {
  const { data, error } = await supabase.rpc('proposals_waiting_for_me')
  if (error) throw error
  const rows = data ?? []
  if (rows.length === 0) return []

  const ids = rows.map(r => r.id)
  const { data: extra, error: e2 } = await supabase
    .from('schedule_proposals')
    .select(`
      id,
      teacher_name,
      schools (name), academic_periods (type),
      proposal_slots (id, section_id, sections (is_open, courses (name)))
    `)
    .in('id', ids)
  if (e2) throw e2
  const byId = new Map((extra ?? []).map(x => [x.id, x]))

  return rows.map(r => {
    const x = byId.get(r.id) ?? {}
    const slots = x.proposal_slots ?? []
    const isSummer = x.academic_periods?.type === 'verano'
    return {
      proposal_id: r.id,
      status: PROPOSAL_STATUS[r.status] ?? r.status,
      submitted_at: r.submitted_at,
      teacher_name: r.teacher_name,
      school_name: x.schools?.name,
      is_summer: isSummer,
      ...(isSummer ? openCourses(slots) : { sections_count: new Set(slots.map(s => s.section_id)).size, slots_count: slots.length })
    }
  }).filter(r => !r.is_summer || r.slots_count > 0)
}

/* Verano: horarios que los alumnos ya ven, antes de que la decisión final los deje como finales */
export async function getSharedSchedules() {
  const { data, error } = await supabase
    .from('schedule_proposals')
    .select(`
      id, shared_at,
      teacher_name,
      academic_periods!inner (is_active, type),
      proposal_slots (section_id, sections (is_open, courses (name)))
    `)
    .eq('status', 'borrador')
    .eq('academic_periods.is_active', true)
    .eq('academic_periods.type', 'verano')
    .not('shared_at', 'is', null)
    .order('shared_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(p => ({
    proposal_id: p.id, shared_at: p.shared_at, teacher_name: p.teacher_name, ...openCourses(p.proposal_slots)
  })).filter(p => p.slots_count > 0)
}

/* Propuesta con secciones, bloques y bitácora */
export async function getProposalForReview(proposalId) {
  const [propRes, logRes] = await Promise.all([
    supabase
      .from('schedule_proposals')
      .select(`
        id, status, version, submitted_at, resolved_at, shared_at,
        teacher_name,
        schools (name), academic_periods (type, state),
        proposal_slots (
          id, section_id, day_of_week, start_time, end_time, category, classroom_id,
          classrooms (id, name),
          sections (id, code, teacher_name, courses (id, code, name))
        )
      `)
      .eq('id', proposalId)
      .single(),
    supabase
      .from('approval_log')
      .select('id, action, actor_role, from_status, to_status, comment, created_at, actor:profiles (full_name)')
      .eq('proposal_id', proposalId)
      .order('created_at', { ascending: true })
  ])
  if (propRes.error) throw propRes.error
  if (logRes.error)  throw logRes.error

  const p = propRes.data
  const isSummer = p.academic_periods?.type === 'verano'
  const sectionsMap = new Map()
  for (const s of p.proposal_slots) {
    if (!sectionsMap.has(s.section_id)) {
      sectionsMap.set(s.section_id, {
        section_id: s.section_id,
        sections: { id: s.sections.id, code: s.sections.code, course_offerings: { courses: s.sections.courses } }
      })
    }
  }

  // Verano: sin letra. Dos grupos del mismo curso se distinguen como «Grupo 1» y «Grupo 2»
  const sections = [...sectionsMap.values()].sort((a, b) => a.sections.code.localeCompare(b.sections.code))
  if (isSummer) {
    const courseOf = x => x.sections.course_offerings.courses.id
    for (const x of sections) {
      const siblings = sections.filter(y => courseOf(y) === courseOf(x))
      x.group_label = siblings.length > 1 ? `Grupo ${siblings.indexOf(x) + 1}` : null
    }
    for (const x of sections) x.sections.code = null
  }

  return {
    proposal: {
      id: p.id,
      is_summer: isSummer,
      is_final: isSummer && !['cursos_en_evaluacion', 'confirmacion_final'].includes(p.academic_periods?.state),   // cerrado el sondeo 2, ya no se devuelve
      status: PROPOSAL_STATUS[p.status] ?? p.status,
      version: p.version,
      submitted_at: p.submitted_at,
      shared_at: p.shared_at,
      teacher_name: p.teacher_name,
      school_name: p.schools?.name
    },
    log: (logRes.data ?? []).map(l => ({
      ...l,
      action: LOG_ACTION[l.action] ?? l.action,
      from_status: PROPOSAL_STATUS[l.from_status] ?? l.from_status,
      actor_name: l.actor_role === 'teacher' ? p.teacher_name : l.actor?.full_name ?? '—'
    })),
    sections,
    slots: p.proposal_slots.map(s => ({
      ...s,
      day_of_week: dayName(s.day_of_week),
      start_time: hhmm(s.start_time),
      end_time: hhmm(s.end_time)
    }))
  }
}

async function transition(proposalId, action, comment) {
  const { error } = await supabase.rpc('transition_proposal', {
    p_proposal_id: proposalId,
    p_action: action,
    p_comment: comment
  })
  if (error) throw error
}


export async function returnProposal(proposalId, comment) {
  if (!comment || !comment.trim()) throw new Error('Indica qué hay que corregir')
  return transition(proposalId, 'devolver', comment)
}

/* Verano: devolver un horario que los alumnos ya ven; ellos pasan a ver «Horario en revisión» */
export async function returnSharedSchedule(proposalId, comment) {
  if (!comment || !comment.trim()) throw new Error('Indica qué hay que corregir')
  const { error } = await supabase.rpc('return_summer_schedule', { p_proposal_id: proposalId, p_comment: comment })
  if (error) throw error
}
