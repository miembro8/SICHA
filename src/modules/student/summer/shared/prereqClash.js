import { prettyCourseName } from '../../../../shared/courseName'

/* Un curso y su prerrequisito no se pueden elegir a la vez, se marque primero el que se marque.
   Devuelve el motivo para mostrarlo en la lista, o null si no choca con nada de lo elegido.
   Se compara por código: el prerrequisito es el curso original y lo elegido puede ser el grupo de su escuela.
   `chosen`: [{ course_code, course_name, prerequisites }] */
export function prereqClash(course, chosen) {
  const dependent = chosen.find(c => c.prerequisites.some(p => p.prerequisite_code === course.course_code))
  if (dependent) return `Es prerrequisito de ${prettyCourseName(dependent.course_name)}, que ya elegiste.`
  const own = (course.prerequisites ?? []).find(p => chosen.some(c => c.course_code === p.prerequisite_code))
  if (own) return `Su prerrequisito, ${prettyCourseName(own.prerequisite_name)}, ya está entre tus cursos elegidos.`
  return null
}
