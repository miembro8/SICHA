import { prettyCourseName } from '../../../../shared/courseName'

/* Adelanto: curso de un ciclo mayor que el ciclo relativo del alumno. Los electivos no tienen ciclo.
   La base aplica la misma regla al guardar. */
export const isAdvance = (course, relativeCycle) =>
  relativeCycle != null && course.cycle_in_plan != null && course.cycle_in_plan > relativeCycle

/* Solo se adelanta un curso. Devuelve el motivo para mostrarlo en la lista, o null si se puede sumar. */
export function advanceClash(course, chosen, relativeCycle) {
  if (!isAdvance(course, relativeCycle)) return null
  const other = chosen.find(c => isAdvance(c, relativeCycle))
  return other ? `Solo puedes adelantar un curso y ya elegiste ${prettyCourseName(other.course_name)}.` : null
}

/* La regla en una frase. El adelanto se menciona solo si hay alguno en la lista. */
export function limitText(max, courses, relativeCycle) {
  const next = courses.find(c => isAdvance(c, relativeCycle))?.cycle_in_plan
  return `Puedes llevar hasta ${max} cursos.` +
    (next ? ` Solo uno puede ser del ciclo ${next}, el siguiente a tu ciclo relativo (${relativeCycle}).` : '')
}

export const tooManyText = (count, max) =>
  `Tienes ${count} cursos y el nuevo reglamento permite como máximo ${max}. Quita ${count - max === 1 ? 'uno' : count - max}.`
