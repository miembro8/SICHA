import { createClient } from '@supabase/supabase-js'

const url  = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anon) {
  throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env')
}

// Si el ingreso con Google falla, el motivo vuelve en la dirección. Se lee antes de crear
// el cliente, que limpia la dirección al iniciar.
export const oauthError = (() => {
  for (const part of [window.location.search, window.location.hash]) {
    const p = new URLSearchParams(part.replace(/^[?#]/, ''))
    if (p.get('error')) return { code: p.get('error'), description: p.get('error_description') ?? '' }
  }
  return null
})()

export const supabase = createClient(url, anon, {
  auth: { persistSession: true, autoRefreshToken: true }
})
