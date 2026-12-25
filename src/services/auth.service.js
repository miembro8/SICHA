import { supabase, oauthError } from './supabase'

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

// La primera vez, la base busca el correo en la tabla accesos y le crea su perfil.
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + '/login',
      // hd: solo cuentas de instituciones; select_account: deja elegir si hay varias abiertas
      queryParams: { hd: '*', prompt: 'select_account' }
    }
  })
  if (error) throw error
}

/* Mensaje si Google devolvió a la persona sin entrar (null si no hubo error) */
export function googleErrorMessage() {
  if (!oauthError) return null
  if (oauthError.code === 'access_denied') return 'No se completó el ingreso con Google. Inténtalo de nuevo.'
  if (/saving new user/i.test(oauthError.description)) {
    return 'Ese correo no está en las listas de SICHA. Entra con tu correo UNI (@uni.pe o @uni.edu.pe). Si ya lo hiciste, avisa al administrador.'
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
