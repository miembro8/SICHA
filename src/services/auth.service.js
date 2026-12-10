import { supabase } from './supabase'

export const UNI_DOMAIN = '@uni.pe'

export async function signIn({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  })
  if (error) {
    if (/confirm/i.test(error.message)) throw new Error('Confirma tu correo antes de iniciar sesión (revisa tu bandeja de entrada).')
    if (/invalid login/i.test(error.message)) throw new Error('Correo o contraseña incorrectos.')
    throw error
  }
  return data
}

// Todos se registran como estudiantes. El rol lo asigna el administrador.
export async function signUp({ email, password, fullName, code, schoolCode }) {
  const cleanEmail = email.trim().toLowerCase()
  if (!cleanEmail.endsWith(UNI_DOMAIN)) {
    throw new Error('Usa tu correo institucional @uni.pe')
  }
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      emailRedirectTo: window.location.origin + '/login',
      data: {
        full_name:   fullName?.trim(),
        code:        code ? code.trim().toUpperCase() : null,
        school_code: schoolCode || null
      }
    }
  })
  if (error) throw error
  // Supabase no avisa si el correo ya existe: devuelve un usuario sin identidades.
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('Ese correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.')
  }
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
