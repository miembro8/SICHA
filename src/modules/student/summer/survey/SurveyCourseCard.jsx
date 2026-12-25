import { prettyCourseName } from '../../../../shared/courseName'
export default function SurveyCourseCard({
  data,
  isOpen,              // ¿los campos son editables? (false cuando el sondeo está guardado)
  canRemove,           // ¿se puede quitar el curso? (true mientras el sondeo esté abierto)
  selectedCourseIds = [],
  askFailed = true,    // el sondeo 2 no pregunta por desaprobaciones
  onChange,
  onChangePrereq,
  onRemove
}) {
  const { course, has_failed, failed_count, prerequisites } = data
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

      {/* Preguntas de desaprobación */}
      {askFailed && <div className="course-pick__questions">
        <div className="form-row" style={{ margin: 0 }}>
          <label className="form-label">¿Has desaprobado este curso?</label>
          <select
            className="form-select"
            disabled={disabled}
            value={String(has_failed)}
            onChange={e => {
              const nuevo = e.target.value === 'true'
              onChange('has_failed', nuevo)
              // Si pasa de "No" a "Sí" y el count era 0, súbelo a 1
              if (nuevo && (!failed_count || failed_count === 0)) {
                onChange('failed_count', 1)
              }
              // Si pasa de "Sí" a "No", vuelve a 0
              if (!nuevo) {
                onChange('failed_count', 0)
              }
            }}
          >
            <option value="false">No</option>
            <option value="true">Sí</option>
          </select>
        </div>

        <div className="form-row" style={{ margin: 0 }}>
          <label className="form-label">¿Cuántas veces?</label>
          <select
            className="form-select"
            disabled={disabled || !has_failed}
            value={failed_count}
            onChange={e => onChange('failed_count', Number(e.target.value))}
          >
            <option value={1}>1 vez</option>
            <option value={2}>2 veces</option>
            <option value={3}>3 veces</option>
          </select>
        </div>
      </div>}
    </div>
  )
}
