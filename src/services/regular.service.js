import { supabase } from './supabase'

export async function getActiveRegularPeriod() {
  const { data, error } = await supabase
    .from('academic_periods')
    .select('*')
    .eq('type', 'regular')
    .eq('is_active', true)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getMyDebtStatus() {
  const { data, error } = await supabase.rpc('my_debt_status')
  if (error) throw error
  return data?.[0] ?? { is_debtor: false, total_amount: 0, items: [] }
}
