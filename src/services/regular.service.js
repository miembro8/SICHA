import { supabase } from './supabase'
import { getActivePeriod } from './periods.service'
import { dayNumber } from '../shared/schedule/days'

export const getActiveRegularPeriod = () => getActivePeriod('regular')

export async function getMyDebtStatus() {
  // RLS: cada alumno solo ve sus propias deudas
  const { data, error } = await supabase
    .from('debtors')
    .select('concept, amount, currency')
    .eq('is_active', true)
  if (error) throw error
  const items = data ?? []
  return {
    is_debtor: items.length > 0,
    total_amount: items.reduce((n, it) => n + Number(it.amount ?? 0), 0),
    items
  }
}

/* ---------- Solicitudes de cambio del alumno ---------- */
export async function getMyChangeRequests(periodId) {
  const { data, error } = await supabase
    .from('change_requests')
    .select(`
      id, request_type, proposed_day, proposed_start, proposed_end, details, reason,
      status, reviewer_comment, created_at, from_slot, is_applied,
      sections (code, teacher_name, courses (code, name))
    `)
    .eq('period_id', periodId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function submitChangeRequest({ sectionId, slotId, type, reason, day, start, end, classroomId, details }) {
  const { data, error } = await supabase.rpc('submit_change_request', {
    p_section_id:   sectionId,
    p_slot_id:      slotId || null,
    p_request_type: type,
    p_reason:       reason,
    p_day:          day ? dayNumber(day) : null,
    p_start:        start || null,
    p_end:          end || null,
    p_classroom:    classroomId || null,
    p_details:      details || null
  })
  if (error) throw error
  return data?.[0] ?? null
}

export async function withdrawChangeRequest(id) {
  const { error } = await supabase.from('change_requests').delete().eq('id', id)
  if (error) throw error
}

/* Pedidos de cambio de una sección, agrupados y sin nombres */
export async function getSectionChangeGroups(sectionId) {
  const { data, error } = await supabase.rpc('section_change_groups', { p_section_id: sectionId })
  if (error) throw error
  return data ?? []
}

/* Cursos del mismo ciclo y sección que chocarían con ese nuevo horario */
export async function getSameCycleClashes({ sectionId, slotId, day, start, end }) {
  const { data, error } = await supabase.rpc('same_cycle_clashes', {
    p_section_id: sectionId, p_day: dayNumber(day), p_start: start, p_end: end,
    p_proposal_id: null, p_ignore_slot: slotId || null
  })
  if (error) throw error
  return data ?? []
}

/* ¿El docente ya envió el horario final de esta sección? (entonces no recibe pedidos) */
export async function isSectionFinal(sectionId) {
  const { data, error } = await supabase.rpc('section_is_final', { p_section_id: sectionId })
  if (error) return false
  return !!data
}
