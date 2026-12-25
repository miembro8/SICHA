import { prettyCourseName } from '../../../../shared/courseName'
import CommitmentPicker from '../shared/CommitmentPicker'

export default function SurveyCourseCard({
  data,
  isOpen,              // ¿los campos son editables? (false cuando el sondeo está guardado)
  canRemove,           // ¿se puede quitar el curso? (true mientras el sondeo esté abierto)
  selectedCourseIds = [],
  onChangePrereq,
  onCommit,            // sondeo 1: marca «sí o sí» u «opcional» (el sondeo 2 lo pide en su lista)
  onRemove
}) {
  const { course, prerequisites, commitment } = data
  const disabled = !isOpen

  const allPrereqsApproved = prerequisites.every(p => p.declared_approved === true)
  const pendingPrereqs = prerequisites.filter(p => p.declared_approved !== true)

  return (
    <div className="course-pick">
      {/* Encabezado */}
      <div className="course-pick__head">
        <div>
          <div className="course-pick__title">{prettyCourseName(course.course_name) || course.course_code}</div>
          <div className="course-pick__code">
            {course.course_code}{course.cycle_in_plan != null && ` · Ciclo ${course.cycle_in_plan}`}
          </div>
        </div>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="course-pick__remove"
          >
            Quitar
          </button>
        )}
      </div>

      {onCommit && (
        <CommitmentPicker id={course.course_id} courseName={prettyCourseName(course.course_name) || course.course_code}
          value={commitment} disabled={!canRemove} onChange={onCommit} />
      )}

      {/* Prerrequisitos (declarados por el estudiante) */}
      {prerequisites.length > 0 && (
        <div className="course-pick__prerequisites">
          <div className="form-label">Prerrequisitos</div>
          {prerequisites.map(pr => {
            const isAlsoSelected = selectedCourseIds.includes(pr.prerequisite_id)
            return (
              <label
                key={pr.prerequisite_id}
                className={`prereq-row ${isAlsoSelected ? 'is-conflict' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={pr.declared_approved === true}
                  disabled={disabled || isAlsoSelected}
                  onChange={e => onChangePrereq(pr.prerequisite_id, e.target.checked)}
                />
                <span>
                  {prettyCourseName(pr.prerequisite_name) || pr.prerequisite_code}{' '}
                  <span className="u-muted" style={{ fontSize: 11 }}>{pr.prerequisite_code}</span>
                </span>
                {isAlsoSelected && (
                  <span className="prereq-status is-conflict">
                    Ya está en tu selección
                  </span>
                )}
              </label>
            )
          })}
          {!allPrereqsApproved &&
            !prerequisites.some(p => selectedCourseIds.includes(p.prerequisite_id)) && (
              <div className="prereq-warning">
                Debes declarar que aprobaste todos los prerrequisitos para llevar este curso.
                {pendingPrereqs.length > 0 && (
                  <>
                    {' '}Pendiente(s): {pendingPrereqs.map(p => p.prerequisite_code).join(', ')}
                  </>
                )}
              </div>
            )}
        </div>
      )}

      {prerequisites.length === 0 && (
        <div className="course-pick__prerequisites">
          <div className="u-muted" style={{ fontSize: 12 }}>
            Este curso no tiene prerrequisitos en tu plan de estudios.
          </div>
        </div>
      )}

    </div>
  )
}
