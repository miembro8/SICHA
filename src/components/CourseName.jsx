import { prettyCourseName } from '../shared/courseName'

/* Nombre del curso. En verano, un curso compartido de distinto ciclo en cada escuela tiene un grupo
   por escuela y su nombre termina en « · ESTADÍSTICA» o « · ECONÓMICA»: eso va como etiqueta. */
export default function CourseName({ name, code }) {
  const [title, school] = (prettyCourseName(name) || code || '').split(' · ')
  return <>{title}{school && <> <span className="school-tag">{school}</span></>}</>
}
