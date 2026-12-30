import CourseName from '../../../../components/CourseName'
import { prettyCourseName } from '../../../../shared/courseName'
import { LetterNote } from '../../../../components/LetterTag'
import CommitmentPicker from '../shared/CommitmentPicker'
import PrereqList from '../shared/PrereqList'

export default function SurveyCourseCard({
  data,
  isOpen,              // ¿se pueden marcar los prerrequisitos? (mientras el sondeo esté abierto)
  hasLetter = false,   // se abre con carta
  letterStatus = 'new', // ver LetterNote; 'fixed': no se puede quitar
  canRemove,           // ¿se puede quitar el curso? (true mientras el sondeo esté abierto)
  selectedCodes = [],
  onChangePrereq,
  onCommit,            // sondeo 1: marca «sí o sí» u «opcional»
  onRemove
}) {
  const { course, prerequisites, commitment } = data
  const disabled = !isOpen

  return (
    <div className="course-pick">
      {/* Encabezado */}
      <div className="course-pick__head">
        <div>
          <div className="course-pick__title"><CourseName name={course.course_name} code={course.course_code} /></div>
          <div className="course-pick__code">
            {course.course_code}{course.cycle_in_plan != null && ` · Ciclo ${course.cycle_in_plan}`}
          </div>
        </div>
        {canRemove && letterStatus !== 'fixed' && (
          <button
            type="button"
            onClick={onRemove}
            className="course-pick__remove"
          >
            Quitar
          </button>
        )}
      </div>

      {hasLetter && <LetterNote status={letterStatus} canChange={canRemove} />}

      {onCommit && (
        <CommitmentPicker id={course.course_id} courseName={prettyCourseName(course.course_name) || course.course_code}
          value={commitment} disabled={!canRemove} onChange={onCommit} />
      )}

      {prerequisites.length > 0 && (
        <PrereqList prerequisites={prerequisites} disabled={disabled} selectedCodes={selectedCodes} onChange={onChangePrereq} />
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
