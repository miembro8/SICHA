import { HOUR_START, HOUR_END } from '../../../shared/schedule/constants'

export const CATEGORIES = [
  { value: 'Teoria',   label: 'Teoría' },
  { value: 'Practica', label: 'Práctica' }
]
export const roomText = c => `${c.name} (${c.type}, cap. ${c.capacity})`

/* Por qué esas horas no valen, o null. weekOnly (verano): el bloque solo se ve en «Vista semanal», no puede quedar fuera de sus horas */
export function hoursError(start, end, weekOnly) {
  if (!start || !end || start >= end) return 'La hora de fin debe ser mayor que la de inicio'
  if (weekOnly && (Number(start.slice(0, 2)) < HOUR_START || end > `${HOUR_END}:00`)) {
    return `La clase debe estar entre las ${String(HOUR_START).padStart(2, '0')}:00 y las ${HOUR_END}:00`
  }
  return null
}
