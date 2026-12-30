/* Cursos elegidos frente al máximo del verano */
export default function CourseCounter({ count, max }) {
  return <span className={`counter ${count >= max ? 'is-full' : ''}`}>{count} de {max} cursos</span>
}
