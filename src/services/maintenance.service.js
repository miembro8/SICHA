import { supabase } from './supabase'

export async function getMaintenance() {
  const { data, error } = await supabase.from('maintenance').select('is_on, message, started_at').single()
  if (error) throw error
  return data
}

/* Para el admin, antes de reanudar: overdue es la fecha que venció (o null) y held, los avisos de Telegram guardados */
export async function getMaintenanceStatus() {
  const { data, error } = await supabase.rpc('maintenance_status')
  if (error) throw error
  return data
}

export async function startMaintenance(message) {
  const { error } = await supabase.rpc('start_maintenance', { p_message: message || null })
  if (error) throw error
}

export async function endMaintenance({ sendNotices, closesAt }) {
  const { error } = await supabase.rpc('end_maintenance', { p_send_notices: sendNotices, p_closes_at: closesAt })
  if (error) throw error
}
