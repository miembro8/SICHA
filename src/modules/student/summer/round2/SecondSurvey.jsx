import { useEffect, useMemo, useState } from 'react'
import {
  getRound2Options, getChangeSlots, getMySummerPlan, getMySurveyRecord,
  getStudentCreditsRecord, saveRound2Credits, submitRound2
} from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import CourseTitle from '../../../../components/CourseTitle'
import WeekGrid from '../../../../components/schedule/WeekGrid'
import { getCourseColor } from '../../../../shared/schedule/colors'
import { dayName } from '../../../../shared/schedule/days'
import { prettyCourseName } from '../../../../shared/courseName'
import PrereqList from '../shared/PrereqList'
import CommitmentPicker from '../shared/CommitmentPicker'
import CommitmentCharts from '../shared/CommitmentCharts'
import { useSummerDemand } from '../shared/useSummerDemand'
import { soles } from '../shared/price'
import { groupLabels } from '../../../../shared/summerGroups'
import { EXPECTED_LAST_PERIOD_CODE, MAX_PERIOD_CREDITS } from '../constants'

const fmt = iso => (iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }).replace(/\.$/, '') : null)   // sin el punto de «p. m.»: lo pone la frase
const nameOf = c => prettyCourseName(c.course_name) || c.course_code
const overlap = (a, b) => a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time
// Dos cursos se cruzan si no hay ninguna combinación de grupos que se pueda llevar a la vez
const coursesClash = (a, b) => {
  const withSlots = c => c.sections.filter(s => s.slots.length > 0)
  const as = withSlots(a), bs = withSlots(b)
  return as.length > 0 && bs.length > 0 &&
    as.every(x => bs.every(y => x.slots.some(p => y.slots.some(q => overlap(p, q)))))
}

const labelsOf = c => groupLabels(c.sections.map(s => s.teacher_name))

const NOT_YET = 'todavía no disponible'

/* Sondeo 2: el alumno decide de nuevo y marca cada curso como «sí o sí» u
   «opcional». Docente, horario y precio aparecen a medida que salen (mode = 'round2').
   Con mode = 'change' es el plazo para reemplazar un curso que no llegó al mínimo. */
export default function SecondSurvey({ period, profile, mode = 'round2' }) {
  const isChange = mode === 'change'
  const [options, setOptions]   = useState([])
  const [picked, setPicked]     = useState([])        // course_id elegidos, en orden
  const [answers, setAnswers]   = useState({})        // compromiso y prerrequisitos por curso
  const [notOpen, setNotOpen]   = useState([])        // elegidos antes que no se abren
  const [slots, setSlots]       = useState(0)
  const [record, setRecord]     = useState(null)      // créditos oficiales
  const [survey, setSurvey]     = useState(null)      // mi registro del sondeo
  const [credits, setCredits]   = useState('')
  const [busy, setBusy]         = useState(true)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState(null)
  const [msg, setMsg]           = useState(null)

  const { rows: demand } = useSummerDemand(period.id)          // alumnos y precio, en vivo
  const liveOf = o => demand.find(d => d.course_id === o.course_id) ?? o

  const MAX = period.max_courses_per_student ?? 2
  const closesAt = isChange ? period.change_closes_at : period.confirmation_closes_at
  const isOpen = period.current_state !== 'sondeo_2_cerrado' && (!closesAt || new Date() < new Date(closesAt))
  const historyIncludesCurrent = record?.last_period_code === EXPECTED_LAST_PERIOD_CODE
  const needsCredits = !isChange && !survey && !historyIncludesCurrent

  async function load() {
    const [opts, plan, rec, sv, n] = await Promise.all([
      getRound2Options(period.id), getMySummerPlan(period.id),
      getStudentCreditsRecord(profile.code), getMySurveyRecord(period.id, profile.id),
      isChange ? getChangeSlots(period.id) : Promise.resolve(0)
    ])
    setOptions(opts)
    setPicked(opts.filter(o => o.selected).map(o => o.course_id))
    setAnswers(Object.fromEntries(opts.map(o => [o.course_id, {
      prerequisites: o.prerequisites,
      commitment: sv?.summer_selections?.find(s => s.course_id === o.course_id)?.commitment ?? null
    }])))
    setNotOpen(plan.filter(c => !c.withdrawn && c.course_status !== 'confirmado'))
    setRecord(rec); setSurvey(sv); setSlots(n)
    setCredits(sv ? String(sv.declared_recent_credits) : '')
  }

  useEffect(() => {
    let alive = true
    setBusy(true)
    load().catch(e => alive && setError(e.message)).finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [period.id, profile?.id, mode])

  const chosen = useMemo(
    () => picked.map(id => options.find(o => o.course_id === id)).filter(Boolean), [picked, options])
  const locked = options.filter(o => o.locked)
  const limit = isChange ? Math.min(MAX, locked.length + slots) : MAX

  const clash = chosen.length === 2 && coursesClash(chosen[0], chosen[1])
  const gridSections = useMemo(() => chosen.flatMap(c => c.sections.map((sec, g) => ({
    section_id: `${c.course_id}-${sec.section_code}`, group_label: labelsOf(c)[g],
    course_id: c.course_id, course_code: c.course_code, course_name: c.course_name,
    color: getCourseColor(c.course_id),
    slots: sec.slots.map((s, i) => ({ ...s, id: i, day_of_week: dayName(s.day_of_week) }))
  }))), [chosen])
  const clashKeys = useMemo(() => new Set(clash ? gridSections.map(s => s.section_id) : []), [clash, gridSections])

  function toggle(o) {
    setError(null); setMsg(null)
    if (picked.includes(o.course_id)) { setPicked(p => p.filter(id => id !== o.course_id)); return }
    const prereqOf = chosen.find(c => c.prerequisites.some(p => p.prerequisite_id === o.course_id))
    const own = o.prerequisites.find(p => picked.includes(p.prerequisite_id))
    if (prereqOf || own) {
      setError(`No puedes llevar ${nameOf(o)} junto con ${prereqOf ? nameOf(prereqOf) : prettyCourseName(own.prerequisite_name)}: uno es prerrequisito del otro.`)
      return
    }
    setPicked(p => [...p, o.course_id])
  }

  const setAnswer = (id, change) => {
    setMsg(null)
    setAnswers(a => ({ ...a, [id]: { ...a[id], ...change(a[id]) } }))
  }

  async function saveCredits() {
    setError(null); setMsg(null)
    const value = Number(credits)
    if (credits === '' || !Number.isInteger(value) || value < 0 || value > MAX_PERIOD_CREDITS) {
      setError(`Ingresa un número entero entre 0 y ${MAX_PERIOD_CREDITS}: es el máximo de créditos que se pueden aprobar en un ciclo.`)
      return
    }
    setSaving(true)
    try {
      await saveRound2Credits(period.id, value)
      await load()
      setMsg('Créditos guardados. La lista ya corresponde a tu nuevo total.')
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  async function save() {
    setError(null); setMsg(null)
    for (const c of chosen) {
      const missing = answers[c.course_id].prerequisites.filter(p => p.declared_approved !== true)
      if (missing.length > 0) {
        setError(`Para llevar ${nameOf(c)} marca que ya aprobaste: ${missing.map(p => prettyCourseName(p.prerequisite_name) || p.prerequisite_code).join(', ')}.`)
        return
      }
      if (!answers[c.course_id].commitment) {
        setError(`Marca si llevarás ${nameOf(c)} sí o sí o si es opcional.`)
        return
      }
    }
    setSaving(true)
    try {
      await submitRound2(period.id, chosen.map(c => ({ course_id: c.course_id, ...answers[c.course_id] })))
      await load()
      setMsg(chosen.length === 0
        ? 'Decisión guardada: no llevarás ninguno de estos cursos.'
        : `Decisión guardada: ${chosen.map(nameOf).join(' y ')}.`)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  if (busy) return <Spinner label="Cargando sondeo 2…" />

  const creditsField = (
    <div className="form-row">
      <label className="form-label" htmlFor="r2-credits">
        ¿Cuántos créditos esperas aprobar en el {EXPECTED_LAST_PERIOD_CODE}?
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id="r2-credits" type="number" min="0" max={MAX_PERIOD_CREDITS} className="form-input"
          value={credits} disabled={!isOpen || saving} onChange={e => { setCredits(e.target.value); setMsg(null) }} />
        {isOpen && (!survey || credits !== String(survey.declared_recent_credits)) && (
          <Button variant="primary" disabled={saving} onClick={saveCredits}>
            {survey ? 'Guardar créditos' : 'Ver cursos'}
          </Button>
        )}
      </div>
      <span className="u-muted" style={{ fontSize: 12 }}>
        {record?.total_credits_approved != null &&
          `Se suman a los ${record.total_credits_approved} que ya tienes hasta el ${record.last_period_code ?? 'último ciclo registrado'}. `}
        Máximo {MAX_PERIOD_CREDITS}.
      </span>
    </div>
  )

  return (
    <div className="plan">
      {isChange ? (
        <div className="alert alert--info">
          <strong>Plazo para cambiar de curso.</strong> Un curso que elegiste no llegó al mínimo de alumnos.
          Puedes pasar a otro que sí se abre{closesAt && <> hasta el <strong>{fmt(closesAt)}</strong></>}. Tus demás cursos se mantienen.
        </div>
      ) : (
        <div className="alert alert--info">
          <strong>Sondeo 2.</strong> Decide de nuevo qué cursos llevarás, hasta {MAX}, y marca si cada uno lo llevas sí o sí o si es opcional.
          El docente, el horario y el precio aparecen a medida que estén disponibles. Al cerrar, el curso que no llegue al mínimo no se abre.
          {closesAt && <> Cierra el <strong>{fmt(closesAt)}</strong>.</>}
        </div>
      )}
      {!isOpen && <div className="alert alert--warning">{isChange ? 'El plazo' : 'El sondeo 2'} ya cerró. Puedes ver tu decisión, pero no cambiarla.</div>}
      {notOpen.length > 0 && (
        <div className="alert alert--warning">
          <strong>{notOpen.length === 1 ? 'Este curso que elegiste no se abre este verano:' : 'Estos cursos que elegiste no se abren este verano:'}</strong>
          <ul style={{ margin: '6px 0 0 18px' }}>
            {notOpen.map(c => <li key={c.course_id}>{nameOf(c)} ({c.interested} de {c.min_interested} alumnos necesarios)</li>)}
          </ul>
        </div>
      )}
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {msg && <div className="alert alert--success" role="status">{msg}</div>}

      {needsCredits ? (
        <Card title="Antes de ver los cursos">{creditsField}</Card>
      ) : (
        <div className="round2__grid">
          <div className="plan__side">
            {options.length > 0 && (
              <Card title="Tu decisión">
                <p style={{ margin: '0 0 10px' }}>
                  {chosen.length === 0 ? 'No llevarás ninguno de estos cursos.' : chosen.map(c => (
                    <span key={c.course_id} style={{ display: 'block' }}>
                      <strong>{nameOf(c)}</strong>: {{ seguro: 'sí o sí', opcional: 'opcional' }[answers[c.course_id].commitment] ?? 'falta marcar si es sí o sí u opcional'}
                    </span>
                  ))}
                </p>
                <Button variant="primary" disabled={!isOpen || saving} onClick={save} style={{ width: '100%' }}>
                  {saving ? 'Guardando…' : 'Guardar mi decisión'}
                </Button>
                {!isChange && (
                  <p className="u-muted" style={{ fontSize: 12, margin: '8px 0 0' }}>
                    {survey?.final_confirmed_at
                      ? `Respondiste el ${fmt(survey.final_confirmed_at)}. ${isOpen ? 'Puedes cambiarla hasta el cierre.' : ''}`
                      : picked.length > 0 && (isOpen ? 'Si no respondes, seguirás contando en los cursos que elegiste en el sondeo 1.' : 'No respondiste: sigues contando en los cursos que elegiste en el sondeo 1.')}
                  </p>
                )}
              </Card>
            )}

            <Card title={isChange ? 'Cursos que sí se abren' : 'Elige tus cursos'}>
              {!isChange && !historyIncludesCurrent && creditsField}
              <div className={`counter ${picked.length >= limit ? 'is-full' : ''}`} style={{ marginBottom: 12 }}>
                Cursos elegidos: {picked.length}/{limit}
              </div>
              {!isChange && isOpen && survey && !survey.final_confirmed_at && options.length > 0 && (
                <p className="u-muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                  {options.some(o => o.selected)
                    ? 'Ya está marcado lo que elegiste en el sondeo 1. Si quitas un curso y guardas, dejas de contar en ese curso.'
                    : notOpen.length > 0 && 'No tienes ninguno marcado porque lo que elegiste en el sondeo 1 no se abre.'}
                </p>
              )}
              {options.length === 0 && (
                <EmptyState icon="☀️" title="No hay cursos abiertos para tu ciclo"
                  description="Ninguno de los cursos que podrían abrirse corresponde a tu ciclo o plan de estudios." />
              )}
              {options.map(o => {
                const on = picked.includes(o.course_id)
                const live = liveOf(o)
                const disabled = !isOpen || saving || o.locked || (!on && picked.length >= limit)
                return (
                  <div key={o.course_id} className={`round2-pick ${on ? 'is-on' : ''} ${disabled && !on ? 'is-off' : ''}`}>
                  <label className="round2-pick__main">
                    <input type="checkbox" checked={on} disabled={disabled} onChange={() => toggle(o)} />
                    <div className="round2-pick__body">
                      <CourseTitle name={o.course_name} code={o.course_code} />
                      {o.sections.map((sec, g) => (
                        <div key={sec.section_code} className="round2-pick__section">
                          <div>{sec.teacher_name ? <strong>{sec.teacher_name}</strong> : <span className="u-muted">Docente: {NOT_YET}</span>}{labelsOf(o)[g] && labelsOf(o)[g] !== sec.teacher_name && ` · ${labelsOf(o)[g]}`}</div>
                          {sec.slots.length === 0
                            ? (sec.schedule_status === 'en_revision'
                              ? <div className="round2-pick__review">Horario en revisión</div>
                              : <div className="u-muted">Horario: {NOT_YET}</div>)
                            : sec.slots.map((s, i) => (
                              <div key={i}>{dayName(s.day_of_week)} {s.start_time}–{s.end_time}{s.classroom_name ? ` · ${s.classroom_name}` : ''}</div>
                            ))}
                        </div>
                      ))}
                      <div className="round2-pick__section">
                        {live.price_per_student != null
                          ? <>Precio estimado: <strong>{soles(live.price_per_student)}</strong></>
                          : <span className="u-muted">Precio: {NOT_YET}</span>}
                      </div>
                      <div className={`round2-pick__count ${live.interested >= live.min_interested ? 'is-ok' : ''}`}>
                        {live.interested} {live.interested === 1 ? 'alumno' : 'alumnos'} <small>· mínimo {live.min_interested}</small>
                      </div>
                      {o.locked && <div className="u-muted" style={{ fontSize: 12 }}>Este curso se mantiene.</div>}
                    </div>
                  </label>
                  {on && (
                    <CommitmentPicker id={o.course_id} courseName={nameOf(o)} value={answers[o.course_id].commitment}
                      disabled={!isOpen || saving} onChange={v => setAnswer(o.course_id, () => ({ commitment: v }))} />
                  )}
                  {on && !o.selected && answers[o.course_id].prerequisites.length > 0 && (
                    <PrereqList prerequisites={answers[o.course_id].prerequisites} disabled={!isOpen || saving} selectedCourseIds={picked}
                      onChange={(pid, ok) => setAnswer(o.course_id, a => ({
                        prerequisites: a.prerequisites.map(p => (p.prerequisite_id === pid ? { ...p, declared_approved: ok } : p))
                      }))} />
                  )}
                  </div>
                )
              })}
              {options.some(o => liveOf(o).price_per_student != null) && (
                <p className="u-muted" style={{ fontSize: 12, margin: 0 }}>
                  El precio se calcula con los alumnos que hay ahora: baja si se suman más y sube si alguno se va.
                </p>
              )}
            </Card>
          </div>

          <div className="plan__side">
            {options.length > 0 && (
              <Card title="Horario de lo que elegiste">
                {clash && <div className="alert alert--warning">Estos dos cursos se cruzan: tendrás clases a la misma hora.</div>}
                {chosen.length === 0
                  ? <p className="u-muted" style={{ margin: 0 }}>Cuando elijas un curso, su horario aparece aquí.</p>
                  : <WeekGrid sections={gridSections} conflictKeys={clashKeys} />}
              </Card>
            )}
          </div>
        </div>
      )}
      {!needsCredits && options.length > 0 && (
        <CommitmentCharts rows={demand.filter(d => options.some(o => o.course_id === d.course_id))} />
      )}
    </div>
  )
}
