import { prettyCourseName } from '../../../../shared/courseName'

/* Un curso y su prerrequisito no se pueden elegir a la vez, se marque primero el que se marque.
   Devuelve el motivo para mostrarlo en la lista, o null si no choca con nada de lo elegido.
   `chosen`: [{ course_id, course_name, prerequisites }] */
export function prereqClash(course, chosen) {
  const dependent = chosen.find(c => c.prerequisites.some(p => p.prerequisite_id === course.course_id))
  if (dependent) return `Es prerrequisito de ${prettyCourseName(dependent.course_name)}, que ya elegiste.`
  const own = (course.prerequisites ?? []).find(p => chosen.some(c => c.course_id === p.prerequisite_id))
  if (own) return `Su prerrequisito, ${prettyCourseName(own.prerequisite_name)}, ya está entre tus cursos elegidos.`
  return null
}
