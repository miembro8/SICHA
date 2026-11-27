import { supabase } from './supabase'

/* ---------- Ofertas del docente ---------- */
export async function getMyOfferings(periodId) {
  const { data, error } = await supabase
    .from('v_teacher_offerings')
    .select('*')
    .eq('period_id', periodId)
    .order('course_code')
  if (error) throw error
  return data ?? []
}

/* ---------- Propuestas ---------- */
export async function getMyProposals(periodId) {
  const { data, error } = await supabase
    .from('schedule_proposals')
    .select(`
      id, status, version, submitted_at, resolved_at, created_at,
      proposal_sections (section_id)
    `)
    .eq('period_id', periodId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function getProposalDetail(proposalId) {
  const { data, error } = await supabase
    .from('schedule_proposals')
    .select(`
      id, status, version, submitted_at, resolved_at,
      proposal_sections (
        section_id,
        sections (
          id, code, offering_id,
          course_offerings (
            course_id,
            courses (id, code, name, cycle)
          )
        )
      ),
      proposal_slots (
        id, section_id, day_of_week, start_time, end_time,
        category, classroom_id,
        classrooms (id, name, type)
      )
    `)
    .eq('id', proposalId)
    .single()
  if (error) throw error
  return data
}

export async function createDraft({ periodId, sectionIds, importFromReference }) {
  const { data, error } = await supabase.rpc('create_proposal_draft', {
    p_period_id: periodId,
    p_section_ids: sectionIds,
    p_import_from_reference: !!importFromReference
  })
  if (error) throw error
  return data
}

export async function replaceProposalSlots(proposalId, slots) {
  const { error } = await supabase.rpc('replace_proposal_slots', {
    p_proposal_id: proposalId,
    p_slots: slots
  })
  if (error) throw error
}

export async function submitProposal(proposalId) {
  const { error } = await supabase.rpc('transition_proposal', {
    p_proposal_id: proposalId,
    p_action: 'submit',
    p_comment: null
  })
  if (error) throw error
}

/* ---------- Sugerencias ---------- */
export async function getMySuggestionGroups(periodId) {
  const { data, error } = await supabase.rpc('get_my_suggestion_groups', {
    p_period_id: periodId
  })
  if (error) throw error
  return data ?? []
}

export async function resolveSuggestionGroup(hash, status, comment = null) {
  const { data, error } = await supabase.rpc('resolve_suggestion_group', {
    p_dedupe_hash: hash,
    p_status: status,
    p_comment: comment
  })
  if (error) throw error
  return data
}

/* ---------- Referencia ---------- */
export async function getReferenceSchedules(fullName) {
  const { data, error } = await supabase
    .from('reference_schedules')
    .select('*')
    .eq('teacher_name', fullName)
    .order('day_of_week')
    .order('start_time')
  if (error) throw error
  return data ?? []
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
