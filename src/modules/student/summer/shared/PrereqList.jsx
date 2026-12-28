import { prettyCourseName } from '../../../../shared/courseName'

const nameOf = p => prettyCourseName(p.prerequisite_name) || p.prerequisite_code

/* Prerrequisitos de un curso: el alumno declara cuáles aprobó (sondeos 1 y 2) */
export default function PrereqList({ prerequisites, disabled, selectedCodes = [], onChange }) {
  const pending = prerequisites.filter(p => p.declared_approved !== true)
  const clashes = prerequisites.some(p => selectedCodes.includes(p.prerequisite_code))
  return (
    <div className="course-pick__prerequisites">
      <div className="form-label">Prerrequisitos</div>
      {prerequisites.map(pr => {
        const isAlsoSelected = selectedCodes.includes(pr.prerequisite_code)
        return (
          <label key={pr.prerequisite_id} className={`prereq-row ${isAlsoSelected ? 'is-conflict' : ''}`}>
            <input type="checkbox" checked={pr.declared_approved === true} disabled={disabled || isAlsoSelected}
              onChange={e => onChange(pr.prerequisite_id, e.target.checked)} />
            <span>
              {nameOf(pr)}{' '}<span className="u-muted" style={{ fontSize: 11 }}>{pr.prerequisite_code}</span>
            </span>
            {isAlsoSelected && <span className="prereq-status is-conflict">Ya está en tu selección</span>}
          </label>
        )
      })}
      {pending.length > 0 && !clashes && (
        <div className="prereq-warning">
          Debes declarar que aprobaste todos los prerrequisitos para llevar este curso.
          {' '}Pendiente(s): {pending.map(nameOf).join(', ')}
        </div>
      )}
    </div>
  )
}
