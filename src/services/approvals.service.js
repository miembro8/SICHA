import { supabase } from './supabase'
import { PROPOSAL_STATUS, LOG_ACTION } from './statusMaps'
import { dayName, hhmm } from '../shared/schedule/days'

/* Cola de propuestas pendientes para el rol actual */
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
      teacher:profiles!schedule_proposals_teacher_id_fkey (full_name),
      departments (name), schools (name),
      proposal_slots (id, section_id)
    `)
    .in('id', ids)
  if (e2) throw e2
  const byId = new Map((extra ?? []).map(x => [x.id, x]))

  return rows.map(r => {
    const x = byId.get(r.id) ?? {}
    return {
      proposal_id: r.id,
      status: PROPOSAL_STATUS[r.status] ?? r.status,
      submitted_at: r.submitted_at,
      teacher_name: x.teacher?.full_name ?? '—',
      department_name: x.departments?.name,
      school_name: x.schools?.name,
      sections_count: new Set((x.proposal_slots ?? []).map(s => s.section_id)).size,
      slots_count: (x.proposal_slots ?? []).length
    }
  })
}

/* Propuesta con secciones, bloques y bitácora */
export async function getProposalForReview(proposalId) {
  const [propRes, logRes] = await Promise.all([
    supabase
      .from('schedule_proposals')
      .select(`
        id, status, version, submitted_at, resolved_at,
        teacher:profiles!schedule_proposals_teacher_id_fkey (full_name),
        departments (name), schools (name),
        proposal_slots (
          id, section_id, day_of_week, start_time, end_time, category, classroom_id,
          classrooms (id, name),
          sections (id, code, courses (id, code, name))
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
  const sectionsMap = new Map()
  for (const s of p.proposal_slots) {
    if (!sectionsMap.has(s.section_id)) {
      sectionsMap.set(s.section_id, {
        section_id: s.section_id,
        sections: { id: s.sections.id, code: s.sections.code, course_offerings: { courses: s.sections.courses } }
      })
    }
  }

  return {
    proposal: {
      id: p.id,
      status: PROPOSAL_STATUS[p.status] ?? p.status,
      version: p.version,
      submitted_at: p.submitted_at,
      teacher_name: p.teacher?.full_name ?? '—',
      department_name: p.departments?.name,
      school_name: p.schools?.name
    },
    log: (logRes.data ?? []).map(l => ({
      ...l,
      action: LOG_ACTION[l.action] ?? l.action,
      from_status: PROPOSAL_STATUS[l.from_status] ?? l.from_status,
      actor_name: l.actor?.full_name ?? '—'
    })),
    sections: [...sectionsMap.values()],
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

export const approveProposal = (id, comment = null) => transition(id, 'aprobar', comment)

export async function rejectProposal(proposalId, comment) {
  if (!comment || !comment.trim()) throw new Error('Debes indicar el motivo del rechazo')
  return transition(proposalId, 'rechazar', comment)
}

export async function returnProposal(proposalId, comment) {
  if (!comment || !comment.trim()) throw new Error('Indica qué debe corregir el docente')
  return transition(proposalId, 'devolver', comment)
}
