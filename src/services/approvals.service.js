import { supabase } from './supabase'

/* Cola de propuestas pendientes para el rol actual */
export async function getMyQueue() {
  const { data, error } = await supabase.rpc('proposals_waiting_for_me')
  if (error) throw error
  return data ?? []
}

/* Propuesta con secciones, slots y log de aprobaciones */
export async function getProposalForReview(proposalId) {
  const [propRes, logRes] = await Promise.all([
    supabase
      .from('v_proposals_detail')
      .select('*')
      .eq('id', proposalId)
      .single(),
    supabase
      .from('v_approval_log')
      .select('*')
      .eq('proposal_id', proposalId)
      .order('created_at', { ascending: true })
  ])
  if (propRes.error) throw propRes.error
  if (logRes.error)  throw logRes.error

  const [sectionsRes, slotsRes] = await Promise.all([
    supabase
      .from('proposal_sections')
      .select(`
        section_id,
        sections (
          id, code,
          course_offerings (
            course_id,
            courses (id, code, name, cycle)
          )
        )
      `)
      .eq('proposal_id', proposalId),
    supabase
      .from('proposal_slots')
      .select(`
        id, section_id, day_of_week, start_time, end_time, category,
        classroom_id,
        classrooms (id, name)
      `)
      .eq('proposal_id', proposalId)
  ])
  if (sectionsRes.error) throw sectionsRes.error
  if (slotsRes.error)    throw slotsRes.error

  return {
    proposal: propRes.data,
    log: logRes.data,
    sections: sectionsRes.data,
    slots: slotsRes.data
  }
}

export async function approveProposal(proposalId, comment = null) {
  const { error } = await supabase.rpc('transition_proposal', {
    p_proposal_id: proposalId,
    p_action: 'approve',
    p_comment: comment
  })
  if (error) throw error
}

export async function rejectProposal(proposalId, comment) {
  if (!comment || !comment.trim()) {
    throw new Error('Debes indicar el motivo del rechazo')
  }
  const { error } = await supabase.rpc('transition_proposal', {
    p_proposal_id: proposalId,
    p_action: 'reject',
    p_comment: comment
  })
  if (error) throw error
}
