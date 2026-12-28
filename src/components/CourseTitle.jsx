import CourseName from './CourseName'

/* Nombre del curso destacado y el código (y sección) en pequeño, debajo. Regla de diseño de SICHA. */
export default function CourseTitle({ name, code, section, extra, inline = false }) {
  const title = <CourseName name={name} code={code} />
  const meta = [code, section && `Sección ${section}`, extra].filter(Boolean).join(' · ')
  if (inline) {
    return (
      <span className="course-title is-inline">
        <strong>{title}</strong>{meta && <small> {meta}</small>}
      </span>
    )
  }
  return (
    <span className="course-title">
      <strong className="course-title__name">{title}</strong>
      {meta && <small className="course-title__meta">{meta}</small>}
    </span>
  )
}
