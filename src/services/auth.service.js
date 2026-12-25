import { supabase, createIsolatedClient } from './supabase'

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

// Las cuentas las crea el administrador (scripts/cuentas) con una contraseña temporal.
export function hasTemporaryPassword(session) {
  return session?.user?.user_metadata?.clave_temporal === true
}

/* Cambia la contraseña del usuario con sesión, solo si escribe bien la actual. */
export async function changePassword({ email, current, next }) {
  await verifyPassword(email, current)
  const { error } = await supabase.auth.updateUser({
    password: next,
    // Supabase también la exige si «Require current password» está activo
    current_password: current,
    data: { clave_temporal: false }
  })
  if (!error) return
  if (error.code === 'same_password') throw new Error('La contraseña nueva debe ser distinta de la actual.')
  if (error.code === 'weak_password') throw new Error('Esa contraseña es muy fácil de adivinar. Prueba con otra más larga.')
  throw error
}

// Se comprueba en un cliente aparte para no tocar la sesión abierta
async function verifyPassword(email, password) {
  const checker = createIsolatedClient()
  const { error } = await checker.auth.signInWithPassword({ email, password })
  if (error) {
    if (error.code === 'invalid_credentials') throw new Error('La contraseña actual no es correcta.')
    if (error.status === 429) throw new Error('Demasiados intentos. Espera unos minutos y vuelve a probar.')
    throw error
  }
  await checker.auth.signOut({ scope: 'local' })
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
