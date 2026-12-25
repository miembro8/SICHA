import { createClient } from '@supabase/supabase-js'

const url  = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anon) {
  throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env')
}

export const supabase = createClient(url, anon, {
  auth: { persistSession: true, autoRefreshToken: true }
})

// Cliente sin sesión guardada: sirve para comprobar una contraseña sin cerrar la sesión actual
export function createIsolatedClient() {
  return createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'sicha-comprobar' }
  })
}
