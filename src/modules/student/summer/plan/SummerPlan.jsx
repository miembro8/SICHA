import CourseName from '../../../../components/CourseName'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../../../hooks/useAuth'
import { getLetterCourseIds, getMyPaymentCourses, getMySummerPlan, getMySurveyRecord } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import GroupsNote from '../shared/GroupsNote'
import LetterTag from '../../../../components/LetterTag'
import WeekGrid from '../../../../components/schedule/WeekGrid'
import { getCourseColor } from '../../../../shared/schedule/colors'
import { dayName } from '../../../../shared/schedule/days'
import { EnrollmentNotice } from '../official/OfficialEnrollment'
import { prettyCourseName } from '../../../../shared/courseName'

/* Verano después del sondeo 2:
   mode = 'result' (decisión final) | 'guide' (horario guía publicado) */
const overlap = (a, b) => a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time

// Solo se abren los cursos que el admin confirmó; los demás que eligió el alumno se muestran aparte
const isOpen = c => c.course_status === 'confirmado'

export default function SummerPlan({ period, mode }) {
  const { profile } = useAuth()
  const [courses, setCourses] = useState([])
  const [letters, setLetters] = useState(new Set())
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    // Quien ya respondió en el plazo de cambio dejó atrás el curso que no se abrió: no se le anuncia otra vez.
    // Los que se cerraron después, en la confirmación final, sí.
    async function load() {
      const [plan, survey] = await Promise.all([getMySummerPlan(period.id), getMySurveyRecord(period.id, profile.id)])
      if (!survey?.change_confirmed_at || plan.every(c => c.withdrawn || isOpen(c))) return plan
      const closedLater = new Set((await getMyPaymentCourses(period.id)).map(c => c.course_id))
      return plan.filter(c => isOpen(c) || closedLater.has(c.course_id))
    }
    load().then(setCourses).catch(e => setError(e.message)).finally(() => setBusy(false))
    getLetterCourseIds(period.id).then(setLetters, () => {})   // solo una marca: sin ella, el plan igual se muestra
  }, [period.id, profile.id])

  // En las etapas finales solo se muestran los cursos con los que el alumno se quedó
  const chosen = useMemo(() => courses.filter(c => !c.withdrawn), [courses])
  const visible = useMemo(() => chosen.filter(isOpen), [chosen])
  const notOpen = useMemo(() => chosen.filter(c => !isOpen(c)), [chosen])

  const gridSections = useMemo(() => visible.flatMap(c => c.groups.map(g => ({
    section_id: `${c.course_id}-${g.key}`,
    group_label: g.label,
    course_id: c.course_id,
    course_code: c.course_code,
    course_name: c.course_name,
    color: getCourseColor(c.course_id),
    slots: g.slots.map((s, i) => ({ ...s, id: i, day_of_week: dayName(s.day_of_week) }))
  }))), [visible])

  // Cruces entre mis cursos: solo si no hay ninguna combinación de grupos que se pueda llevar a la vez
  const clashes = useMemo(() => {
    const list = []
    const name = c => prettyCourseName(c.course_name) || c.course_code
    for (let i = 0; i < visible.length; i++) for (let j = i + 1; j < visible.length; j++) {
      const a = visible[i], b = visible[j]
      const found = a.groups.flatMap(x => b.groups.map(y =>
        x.slots.flatMap(p => y.slots.filter(q => overlap(p, q)).map(q => ({
          a: a.course_id, b: b.course_id, aName: name(a), bName: name(b), day: dayName(p.day_of_week),
          start: p.start_time > q.start_time ? p.start_time : q.start_time,
          end: p.end_time < q.end_time ? p.end_time : q.end_time })))))
      if (found.length && found.every(f => f.length)) list.push(...found[0])
    }
    return list
  }, [visible])
  const clashKeys = useMemo(() => new Set(
    gridSections.filter(s => clashes.some(c => c.a === s.course_id || c.b === s.course_id)).map(s => s.section_id)
  ), [clashes, gridSections])

  if (busy) return <Spinner />

  if (error) return <div className="alert alert--error">{error}</div>

  if (chosen.length === 0) {
    return (
      <Card title="Tus cursos de verano">
        <EmptyState icon="☀️" title="No elegiste cursos este verano"
          description="Aquí se muestra el horario de quienes eligieron cursos en los sondeos." />
      </Card>
    )
  }

  return (
    <div className="plan">
      {mode === 'guide' ? (
        <div className="alert alert--warning">
          Este es un <strong>horario guía</strong>. La sección la designa la facultad y sale con el horario oficial;
          SICHA solo estima cuántos alumnos habrá por curso.
        </div>
      ) : visible.length > 0 && (
        <div className="alert alert--info">
          <strong>{visible.length === 1 ? 'Tu curso se abre este verano.' : 'Tus cursos se abren este verano.'}</strong> El
          horario es el mismo que viste en el sondeo 2. SICHA te avisará cuando {period.payment_closed_at ? 'se publique el horario guía' : 'se abra la confirmación final'}.
        </div>
      )}

      {notOpen.length > 0 && (
        <div className="alert alert--warning">
          <strong>{notOpen.length === 1 ? 'Este curso que elegiste no se abre este verano:' : 'Estos cursos que elegiste no se abren este verano:'}</strong>
          <ul style={{ margin: '6px 0 0 18px' }}>
            {notOpen.map(c => (
              <li key={c.course_id}><CourseName name={c.course_name} code={c.course_code} /> <span className="u-muted">({c.course_code})</span>{c.interested < c.min_interested && `: ${c.interested} de ${c.min_interested} alumnos necesarios`}</li>
            ))}
          </ul>
        </div>
      )}

      {visible.length === 0 ? (
        <Card title="Tus cursos de verano">
          <EmptyState icon="☀️" title="No tienes cursos que se abran este verano"
            description={mode === 'guide' ? 'No tienes horario guía porque no llevas ningún curso que se abra.' : 'No tendrás horario guía porque no llevas ningún curso que se abra.'} />
        </Card>
      ) : (
      <div className="plan__grid">
        <Card title={mode === 'guide' ? 'Tu horario guía' : 'Tu horario'}>
          {gridSections.length === 0
            ? <div className="week-empty">El horario de tus cursos está en revisión o todavía no está disponible.</div>
            : <WeekGrid sections={gridSections} conflictKeys={clashKeys} />}
          {clashes.length > 0 && (
            <div className="alert alert--warning" style={{ marginTop: 12 }}>
              <strong>Tus cursos se cruzan:</strong>
              <ul style={{ margin: '6px 0 0 18px' }}>
                {clashes.map((c, i) => <li key={i}>{c.aName} y {c.bName}: {c.day} {c.start}–{c.end}</li>)}
              </ul>
            </div>
          )}
        </Card>

        <div className="plan__side">
          {visible.map(c => {
            return (
              <Card key={c.course_id} title={<><CourseName name={c.course_name} code={c.course_code} /> · {c.course_code}</>}>
                <div className="plan-course__meta">
                  {c.interested} {c.interested === 1 ? 'alumno' : 'alumnos'} (mínimo {c.min_interested}){letters.has(c.course_id) && <> <LetterTag>Se abre con carta</LetterTag></>}
                </div>
                <GroupsNote teachers={c.groups.map(g => g.teacher_name)} />
                {c.groups.length > 0 ? c.groups.map(g => (
                  <div key={g.key}>
                    <div>{g.teacher_name ? <strong>{g.teacher_name}</strong> : 'Docente por confirmar'}{g.label && g.label !== g.teacher_name && ` · ${g.label}`}</div>
                    <ul className="plan-course__slots">
                      {g.slots.map((sl, i) => (
                        <li key={i}>{dayName(sl.day_of_week)} {sl.start_time}–{sl.end_time} · {sl.category}{sl.classroom_name ? ` · ${sl.classroom_name}` : ''}</li>
                      ))}
                    </ul>
                  </div>
                )) : <p className="u-muted" style={{ fontSize: 13 }}>Horario aún no compartido.</p>}

                <div className="alert alert--success" style={{ marginTop: 8 }}>Se abre este verano.</div>
              </Card>
            )
          })}

          {mode === 'guide' && <EnrollmentNotice period={period} />}
        </div>
      </div>
      )}
    </div>
  )
}
