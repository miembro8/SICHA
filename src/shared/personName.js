import { prettyCourseName } from './courseName'

// Las listas de la facultad traen los nombres en mayúsculas
const isAllCaps = name => name === name.toUpperCase()

// "JOAQUIN MATÍAS LOPEZ OCAMPO" → "Joaquin Matías Lopez Ocampo"; "Helfer Molina" queda igual
export function prettyPersonName(name) {
  if (!name) return ''
  return isAllCaps(name) ? prettyCourseName(name) : name
}

// Nombre para saludar
export function greetingName(profile) {
  return prettyPersonName(profile?.full_name).split(' ')[0]
}
