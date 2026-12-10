import { supabase } from './supabase'

export async function getProfileByAuthId(authId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*, schools (code, name)')
    .eq('id', authId)
    .single()
  if (error) throw error
  return data
}
