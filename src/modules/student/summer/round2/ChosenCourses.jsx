import CourseName from '../../../../components/CourseName'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import { getCourseColor } from '../../../../shared/schedule/colors'
import { prettyCourseName } from '../../../../shared/courseName'
import CourseCounter from '../shared/CourseCounter'
import { soles } from '../shared/price'

const nameOf = c => prettyCourseName(c.course_name) || c.course_code

/* Lo que el alumno lleva marcado, junto y encima de la lista. El color de cada curso es el de su horario.
   En cada curso marca si lo lleva o no.
   `items`: { course, live, takes, isFixed, isUnsigned, canChange, needsPrereqs }. `children`: mensajes y botón de guardar. */
export default function ChosenCourses({ items, count, max, disabled, onToggle, children }) {
  return (
    <Card title="Tus cursos elegidos" actions={<CourseCounter count={count} max={max} />}>
      {items.map(({ course: c, live, takes, isFixed, isUnsigned, canChange, needsPrereqs }) => (
        <div key={c.course_id} className="chosen-row" style={{ borderColor: getCourseColor(c.course_id) }}>
          <div className="chosen-row__top">
            <strong><CourseName name={c.course_name} code={c.course_code} /></strong>
          </div>
          <div className="chosen-row__meta">
            {c.course_code} · {c.credits} créditos · {c.course_status !== 'confirmado'
              ? 'todavía no se abre'
              : live.price_per_student != null
                ? <><strong>{soles(live.price_per_student)}</strong> precio estimado</>
                : 'precio todavía no disponible'}
          </div>
          {isFixed && <div className="chosen-row__meta">Estás en la carta: no puedes quitarlo.</div>}
          {isUnsigned && <div className="chosen-row__warn">Faltas en la carta: todavía no cuentas en este curso.</div>}
          {canChange && (
            <div className="commit-picker" role="radiogroup" aria-label={`¿Llevas ${nameOf(c)}?`}>
              {[[true, 'Lo llevo'], [false, 'No lo llevo']].map(([value, label]) => (
                <label key={label} className={takes === value ? 'is-on' : ''}>
                  <input type="radio" name={`lleva-${c.course_id}`} checked={takes === value} disabled={disabled} onChange={() => onToggle(c)} />
                  {label}
                </label>
              ))}
            </div>
          )}
          {needsPrereqs && <div className="chosen-row__warn">Falta marcar en la lista que aprobaste sus prerrequisitos.</div>}
        </div>
      ))}
      {children}
    </Card>
  )
}

/* Celular: al bajar por la lista, recuerda cuánto lleva elegido y permite volver al bloque */
export function ChosenBar({ courses, max, onGo }) {
  return (
    <div className="chosen-bar">
      <span>
        <strong>{courses.length} {courses.length === 1 ? 'curso elegido' : 'cursos elegidos'}</strong><br />
        Máximo {max}
      </span>
      <Button variant="primary" size="sm" onClick={onGo}>Ver mis cursos</Button>
    </div>
  )
}
