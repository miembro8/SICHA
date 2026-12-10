// La base guarda el día como número (1 = lunes … 7 = domingo).
// La interfaz trabaja con el nombre del día.
export const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export const dayName   = n => DAY_NAMES[(Number(n) || 1) - 1] ?? 'Lunes'
export const dayNumber = name => {
  if (typeof name === 'number') return name
  const i = DAY_NAMES.indexOf(name)
  return i >= 0 ? i + 1 : 1
}

export const hhmm = t => (t ? String(t).slice(0, 5) : t)
