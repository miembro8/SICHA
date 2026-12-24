import { useEffect, useMemo, useState } from 'react'
import {
  getMySummerPlan, confirmSummerCourses, getMyFinalConfirmation
} from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import WeekGrid from '../../../../components/schedule/WeekGrid'
import { getCourseColor } from '../../../../shared/schedule/colors'
import { dayName } from '../../../../shared/schedule/days'
import { EnrollmentNotice } from '../official/OfficialEnrollment'
import { prettyCourseName } from '../../../../shared/courseName'

/* Etapas del verano después del sondeo:
   mode = 'confirm' (confirmación final) | 'result' (recuento final) | 'guide' (horario guía publicado) */
const fmt = iso => (iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : null)
const overlap = (a, b) => a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time

export default function SummerPlan({ period, profile, mode }) {
  const [courses, setCourses] = useState([])
  const [keep, setKeep] = useState({})
  const [confirmedAt, setConfirmedAt] = useState(null)
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)

  async function load() {
    const [plan, conf] = await Promise.all([
      getMySummerPlan(period.id),
      getMyFinalConfirmation(period.id, profile.id)
    ])
    setCourses(plan)
    setConfirmedAt(conf)
    setKeep(Object.fromEntries(plan.map(c => [c.course_id, !c.withdrawn])))
  }

  useEffect(() => {
    (async () => {
      try { await load() } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
  }, [period.id])

  // En las etapas finales solo se muestran los cursos con los que el alumno se quedó
  const visible = useMemo(() => (
    mode === 'confirm' ? courses : courses.filter(c => !c.withdrawn)
  ), [courses, mode])

  const gridSections = useMemo(() => visible
    .filter(c => !(mode === 'confirm' && !keep[c.course_id]))
    .filter(c => !((mode === 'result' || mode === 'guide') && c.course_status === 'descartado'))
    .map(c => ({
      section_id: c.course_id,
      section_code: c.slots[0]?.section_code ?? '',
      course_id: c.course_id,
      course_code: c.course_code,
      course_name: c.course_name,
      color: getCourseColor(c.course_id),
      slots: c.slots.map((s, i) => ({ ...s, id: i, day_of_week: dayName(s.day_of_week) }))
    })), [visible, keep, mode])

  // Cruces entre mis cursos
  const clashes = useMemo(() => {
    const list = []
    const cs = gridSections
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = visible.find(c => c.course_id === cs[i].course_id)
      const b = visible.find(c => c.course_id === cs[j].course_id)
      for (const x of a.slots) for (const y of b.slots) {
        if (overlap(x, y)) list.push({ a: a.course_code, b: b.course_code, day: dayName(x.day_of_week),
          start: x.start_time > y.start_time ? x.start_time : y.start_time,
          end: x.end_time < y.end_time ? x.end_time : y.end_time })
      }
    }
    return list
  }, [gridSections, visible])
  const clashKeys = useMemo(() => new Set(
    clashes.flatMap(c => gridSections.filter(s => s.course_code === c.a || s.course_code === c.b).map(s => s.section_id))
  ), [clashes, gridSections])

  async function run(fn, okMsg) {
    setSaving(true); setError(null); setMsg(null)
    try { await fn(); await load(); setMsg(okMsg); return true } catch (e) { setError(e.message); return false } finally { setSaving(false) }
  }

  if (busy) return <Spinner />

  if (courses.length === 0) {
    return (
      <Card title="Tus cursos de verano">
        <EmptyState icon="☀️" title="No participaste en el sondeo"
          description="Solo los alumnos que eligieron cursos en el sondeo siguen estas etapas." />
      </Card>
    )
  }

  const confOpen = mode === 'confirm' && (!period.confirmation_closes_at || new Date() < new Date(period.confirmation_closes_at))

  return (
    <div className="plan">
      {mode === 'confirm' && (
        <div className="alert alert--info">
          <strong>Confirmación final.</strong> Este es el horario que propone el docente de cada curso. Marca con qué cursos te quedas.
          No puedes agregar cursos nuevos. Si un curso queda por debajo del mínimo de alumnos, no se abrirá.
          {period.confirmation_closes_at && <> Cierra el <strong>{fmt(period.confirmation_closes_at)}</strong></>}
        </div>
      )}
      {(mode === 'result' || mode === 'guide') && (
        <div className="alert alert--warning">
          Este es un <strong>horario guía</strong>. La sección real la asigna la matrícula oficial de la UNI;
          SICHA solo estima cuántos alumnos habrá por curso.
        </div>
      )}
      {error && <div className="alert alert--error">{error}</div>}
      {msg && <div className="alert alert--success">{msg}</div>}

      <div className="plan__grid">
        <Card title={mode === 'guide' ? 'Tu horario guía' : 'Horario de tus cursos'}>
          {gridSections.every(s => s.slots.length === 0)
            ? <div className="week-empty">Los docentes aún no comparten el horario de tus cursos.</div>
            : <WeekGrid sections={gridSections} conflictKeys={clashKeys} />}
          {clashes.length > 0 && (
            <div className="alert alert--warning" style={{ marginTop: 12 }}>
              <strong>Tus cursos se cruzan:</strong>
              <ul style={{ margin: '6px 0 0 18px' }}>
                {clashes.map((c, i) => <li key={i}>{c.a} y {c.b}: {c.day} {c.start}–{c.end}</li>)}
              </ul>
            </div>
          )}
        </Card>

        <div className="plan__side">
          {visible.map(c => {
            const fallen = c.course_status === 'descartado'
            return (
              <Card key={c.course_id} title={`${prettyCourseName(c.course_name) || c.course_code} · ${c.course_code}`}>
                <div className="plan-course__meta">
                  {c.teacher_name ? `Docente: ${c.teacher_name}` : 'Docente por confirmar'}
                  {' · '}{c.interested} alumnos (mínimo {c.min_interested})
                  {c.source === 'propuesta' && mode !== 'guide' && ' · horario propuesto'}
                </div>
                {c.slots.length > 0 ? (
                  <ul className="plan-course__slots">
                    {c.slots.map((sl, i) => (
                      <li key={i}>{dayName(sl.day_of_week)} {sl.start_time}–{sl.end_time} · {sl.category}{sl.classroom_name ? ` · ${sl.classroom_name}` : ''}</li>
                    ))}
                  </ul>
                ) : <p className="u-muted" style={{ fontSize: 13 }}>Horario aún no compartido.</p>}

                {(mode === 'result' || mode === 'guide') && (
                  <div className={`alert ${fallen ? 'alert--error' : 'alert--success'}`} style={{ marginTop: 8 }}>
                    {fallen ? 'No se abrirá: no alcanzó el mínimo de alumnos.' : 'Se abre este verano.'}
                  </div>
                )}

                {mode === 'confirm' && (
                  <div className="plan-keep">
                    <label><input type="radio" name={`k-${c.course_id}`} checked={!!keep[c.course_id]} disabled={!confOpen || saving}
                      onChange={() => setKeep(k => ({ ...k, [c.course_id]: true }))} /> Me quedo</label>
                    <label><input type="radio" name={`k-${c.course_id}`} checked={!keep[c.course_id]} disabled={!confOpen || saving}
                      onChange={() => setKeep(k => ({ ...k, [c.course_id]: false }))} /> Me retiro</label>
                  </div>
                )}
              </Card>
            )
          })}

          {mode === 'guide' && <EnrollmentNotice period={period} />}

          {mode === 'confirm' && (
            <Card title="Tu decisión">
              {confirmedAt && <p className="u-muted" style={{ fontSize: 13 }}>Confirmaste el {fmt(confirmedAt)} Puedes cambiarla hasta el cierre.</p>}
              <Button variant="primary" disabled={!confOpen || saving}
                onClick={() => run(() => confirmSummerCourses(period.id, Object.keys(keep).filter(k => keep[k])),
                  'Decisión guardada')}>
                {confirmedAt ? 'Actualizar mi decisión' : 'Confirmar mi decisión'}
              </Button>
              {!confirmedAt && <p className="u-muted" style={{ fontSize: 12, marginTop: 8 }}>Si no confirmas, seguirás inscrito en los cursos que elegiste.</p>}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
