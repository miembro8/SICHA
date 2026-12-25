import { useEffect, useState } from 'react'
import { getMyDiscardedCourses, getSurvey } from '../../../../services/summer.service'
import { prettyCourseName } from '../../../../shared/courseName'
import DiscardedNotice from '../shared/DiscardedNotice'
import DemandPanel from '../shared/DemandPanel'

const COMMITMENT = { seguro: 'sí o sí', opcional: 'opcional' }

/* Entre los dos sondeos el alumno no tiene nada que hacer: un aviso con lo que eligió y la demanda. */
export default function WaitingEvaluation({ period, profile }) {
  const [courses, setCourses] = useState(null)      // null: cargando o sin conexión, no se afirma nada
  const [discarded, setDiscarded] = useState([])

  useEffect(() => {
    Promise.all([getSurvey(profile.id, period.id), getMyDiscardedCourses(period.id)]).then(([s, dropped]) => {
      setCourses((s?.survey_courses ?? []).filter(c => !dropped.some(d => d.course_id === c.course_id)))
      setDiscarded(dropped)
    }, () => {})
  }, [profile.id, period.id])

  return (
    <div className="waiting">
      <div className="alert alert--info" style={{ display: 'block' }}>
        <p>
          <strong>Estamos evaluando qué cursos se abren.</strong> No necesitas hacer nada por ahora: en el sondeo 2 verás
          el docente, el horario y el precio, y podrás decidir de nuevo.
        </p>
        {courses?.length > 0 && (
          <div className="waiting__courses">
            <span>{courses.length === 1 ? 'Tu curso:' : 'Tus cursos:'}</span>
            {courses.map(c => (
              <span key={c.course_id} className="waiting__course">
                <strong>{prettyCourseName(c.courses?.name) || c.courses?.code}</strong>{COMMITMENT[c.commitment] && ` · ${COMMITMENT[c.commitment]}`}
              </span>
            ))}
          </div>
        )}
        {courses?.length === 0 && discarded.length === 0 && <p style={{ marginTop: 6 }}>No elegiste cursos en el sondeo 1. Podrás elegir en el sondeo 2.</p>}
      </div>

      <DiscardedNotice courses={discarded} hint="Podrás elegir otro en el sondeo 2." />

      <DemandPanel periodId={period.id} schoolId={profile?.school_id} />
    </div>
  )
}
