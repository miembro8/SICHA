import { supabase } from './supabase'

// Las dos escuelas de la facultad. Se usan en el registro, antes de iniciar sesión.
export const SCHOOLS = [
  { code: 'EPIES', name: 'Escuela Profesional de Ingeniería Estadística' },
  { code: 'EPIEC', name: 'Escuela Profesional de Ingeniería Económica' }
]

export async function getSchools() {
  const { data, error } = await supabase
    .from('schools')
    .select('id, code, name')
    .order('name')
  if (error) throw error
  return data ?? []
}
