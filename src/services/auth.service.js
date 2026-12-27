import { supabase, oauthError } from './supabase'

// La primera vez, la base busca el correo en la tabla accesos y le crea su perfil.
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + '/login',
      // Deja elegir la cuenta si hay varias abiertas. Quién puede entrar lo decide la tabla accesos.
      queryParams: { prompt: 'select_account' }
    }
  })
  if (error) throw error
}

// Solo en la SICHA de prueba: cuentas ficticias con una contraseña que no protege nada
export async function signInAsTest(email) {
  const { error } = await supabase.auth.signInWithPassword({ email, password: 'sicha-solo-prueba-2026' })
  if (error) throw error
}

/* Mensaje si Google devolvió a la persona sin entrar (null si no hubo error) */
export function googleErrorMessage() {
  if (!oauthError) return null
  if (oauthError.code === 'access_denied') return 'No se completó el ingreso con Google. Inténtalo de nuevo.'
  if (/saving new user/i.test(oauthError.description)) {
    return 'Ese correo no está en las listas de SICHA. Entra con tu correo UNI (@uni.pe o @uni.edu.pe). Si ya lo hiciste, avisa al tercio estudiantil.'
  }
  return 'No se pudo entrar con Google. Inténtalo de nuevo en unos minutos.'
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
