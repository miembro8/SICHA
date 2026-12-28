import CourseName from '../../../../components/CourseName'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import { getCourseColor } from '../../../../shared/schedule/colors'
import { prettyCourseName } from '../../../../shared/courseName'
import CommitmentPicker from '../shared/CommitmentPicker'
import CreditCounter, { sumCredits } from '../shared/CreditCounter'
import { soles } from '../shared/price'

const nameOf = c => prettyCourseName(c.course_name) || c.course_code

/* Lo que el alumno lleva marcado, junto y encima de la lista. El color de cada curso es el de su horario.
   `items`: { course, live, commitment, isFixed, isUnsigned, canRemove, needsPrereqs }. `children`: mensajes y botón de guardar. */
export default function ChosenCourses({ items, max, full, disabled, onCommit, onRemove, children }) {
  return (
    <Card title="Tus cursos elegidos" actions={<CreditCounter courses={items.map(i => i.course)} max={max} full={full} />}>
      {items.map(({ course: c, live, commitment, isFixed, isUnsigned, canRemove, needsPrereqs }) => (
        <div key={c.course_id} className="chosen-row" style={{ borderColor: getCourseColor(c.course_id) }}>
          <div className="chosen-row__top">
            <strong><CourseName name={c.course_name} code={c.course_code} /></strong>
            {canRemove && (
              <button type="button" className="chosen-row__remove" disabled={disabled}
                aria-label={`Quitar ${nameOf(c)}`} onClick={() => onRemove(c)}>Quitar</button>
            )}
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
          <CommitmentPicker id={`elegido-${c.course_id}`} courseName={nameOf(c)} value={commitment}
            disabled={disabled} onChange={v => onCommit(c, v)} />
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
        {sumCredits(courses)} de {max} créditos
      </span>
      <Button variant="primary" size="sm" onClick={onGo}>Ver mis cursos</Button>
    </div>
  )
}
