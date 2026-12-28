import { createClient } from '@supabase/supabase-js'
import { busyFetch } from './busyFetch'

// SICHA DE PRUEBA: esta rama usa siempre el proyecto «SICHA PRUEBA», nunca la base real. No mezclar con main.
const url  = 'https://lfsfrhhdrwqqivsqjadt.supabase.co'
const anon = 'sb_publishable_0So0TQb1K9UZ6dUw3lZVTw_J2Xvgide'

// Si el ingreso con Google falla, el motivo vuelve en la dirección. Se lee antes de crear
// el cliente, que limpia la dirección al iniciar.
export const oauthError = (() => {
  for (const part of [window.location.search, window.location.hash]) {
    const p = new URLSearchParams(part.replace(/^[?#]/, ''))
    if (p.get('error')) return { code: p.get('error'), description: p.get('error_description') ?? '' }
  }
  return null
})()

// La sesión se guarda en el navegador sin las llaves de Google (provider_token):
// SICHA no usa ningún servicio de Google después del ingreso.
const sessionStore = {
  getItem: key => localStorage.getItem(key),
  removeItem: key => localStorage.removeItem(key),
  setItem(key, value) {
    localStorage.setItem(key, withoutGoogleKeys(value))
  }
}

function withoutGoogleKeys(value) {
  try {
    const session = JSON.parse(value)
    if (!session || typeof session !== 'object') return value
    delete session.provider_token
    delete session.provider_refresh_token
    return JSON.stringify(session)
  } catch {
    return value
  }
}

export const supabase = createClient(url, anon, {
  global: { fetch: busyFetch },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: sessionStore,
    flowType: 'pkce'   // Google vuelve con un código de un solo uso, no con la sesión en la dirección
  }
})
