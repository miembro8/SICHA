import { prettyCourseName } from '../../../../shared/courseName'

const ELECTIVES_FROM = 6   // los electivos no tienen ciclo: corresponden desde el 6.º ciclo relativo
const cycleFor = c => c.course_type && c.course_type !== 'obligatorio' ? ELECTIVES_FROM : c.cycle_in_plan

/* Adelanto: curso de un ciclo mayor que el ciclo relativo del alumno, o un electivo si está en 5.º.
   La base aplica la misma regla al guardar. */
export const isAdvance = (course, relativeCycle) =>
  relativeCycle != null && cycleFor(course) != null && cycleFor(course) > relativeCycle

/* Solo se adelanta un curso. Devuelve el motivo para mostrarlo en la lista, o null si se puede sumar. */
export function advanceClash(course, chosen, relativeCycle) {
  if (!isAdvance(course, relativeCycle)) return null
  const other = chosen.find(c => isAdvance(c, relativeCycle))
  return other ? `Solo puedes adelantar un curso y ya elegiste ${prettyCourseName(other.course_name)}.` : null
}

/* La regla en una frase. El adelanto se menciona solo si hay alguno en la lista. */
export function limitText(max, courses, relativeCycle) {
  const ahead = courses.filter(c => isAdvance(c, relativeCycle))
  if (!ahead.length) return `Puedes llevar hasta ${max} cursos.`
  const elective = ahead.some(c => c.cycle_in_plan == null) ? 'electivo o ' : ''
  return `Puedes llevar hasta ${max} cursos. Solo uno puede ser ${elective}del ciclo siguiente a tu ciclo relativo (${relativeCycle}).`
}

export const tooManyText = (count, max) =>
  `Tienes ${count} cursos y el nuevo reglamento permite como máximo ${max}. Quita ${count - max === 1 ? 'uno' : count - max}.`
