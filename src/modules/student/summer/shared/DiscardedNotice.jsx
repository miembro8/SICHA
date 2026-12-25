import { prettyCourseName } from '../../../../shared/courseName'

/* Cursos que el alumno eligió y ya no se abren: salieron de la lista, pero se le avisa. */
export default function DiscardedNotice({ courses, hint }) {
  if (courses.length === 0) return null
  const one = courses.length === 1
  return (
    <div className="alert alert--warning">
      <strong>{one ? 'Un curso que elegiste no se abre este verano:' : 'Estos cursos que elegiste no se abren este verano:'}</strong>
      {' '}{courses.map(c => prettyCourseName(c.course_name) || c.course_code).join(', ')}.{hint && ` ${hint}`}
    </div>
  )
}
