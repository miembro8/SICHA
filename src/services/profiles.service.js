import { supabase } from './supabase'

export async function getProfileByAuthId(authId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('auth_id', authId)
    .single()
  if (error) throw error
  return data
}
