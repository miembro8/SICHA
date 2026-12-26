import { supabase } from './supabase'

export async function getSchools() {
  const { data, error } = await supabase
    .from('schools')
    .select('id, code, name')
    .order('name')
  if (error) throw error
  return data ?? []
}
