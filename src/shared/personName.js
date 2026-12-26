import { prettyCourseName } from './courseName'

// Las listas de la facultad traen los nombres en mayúsculas
const isAllCaps = name => name === name.toUpperCase()

// "JOAQUIN MATÍAS LOPEZ OCAMPO" → "Joaquin Matías Lopez Ocampo"; "Helfer Molina" queda igual
export function prettyPersonName(name) {
  if (!name) return ''
  return isAllCaps(name) ? prettyCourseName(name) : name
}

// Nombre para saludar. En la lista de docentes van primero los apellidos, así que ahí no se adivina.
export function greetingName(profile) {
  const name = profile?.full_name ?? ''
  if (profile?.role === 'teacher' && isAllCaps(name)) return ''
  return prettyPersonName(name).split(' ')[0]
}
