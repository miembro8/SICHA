import { supabase } from './supabase'

// La interfaz lee el estado como `current_state`; en la base se llama `state`.
const withAlias = p => (p ? { ...p, current_state: p.state } : p)

export async function getActivePeriod(type) {
  let q = supabase.from('academic_periods').select('*').eq('is_active', true)
  if (type) q = q.eq('type', type)
  const { data, error } = await q.order('type').limit(1).maybeSingle()
  if (error) throw error
  return withAlias(data)
}

export async function listPeriods() {
  const { data, error } = await supabase
    .from('academic_periods')
    .select('*')
    .order('code', { ascending: false })
  if (error) throw error
  return (data ?? []).map(withAlias)
}
