import { supabase } from './supabase'

export async function signIn({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function signUp({ email, password, fullName, code, role, schoolId }) {
  const normalizedCode = code
    ? code.trim().toUpperCase()
    : null

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName?.trim(),
        code: normalizedCode,
        role: role || 'student',
        school_id: schoolId || null
      }
    }
  })
  if (error) throw error
  return data
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export function onAuthChange(cb) {
  return supabase.auth.onAuthStateChange((_event, session) => cb(session))
}

export async function getSession() {
  const { data } = await supabase.auth.getSession()
  return data.session
}
