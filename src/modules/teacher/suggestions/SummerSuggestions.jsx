import { useEffect, useState } from 'react'
import { getSummerSuggestionGroups, resolveSummerSuggestions } from '../../../services/teacher.service'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import CourseTitle from '../../../components/CourseTitle'

const STAGE_NOTE = {
  configuracion: 'El sondeo de verano aún no empieza.',
  sondeo_abierto: 'El sondeo sigue abierto: los alumnos todavía están eligiendo cursos. Las sugerencias llegan después, cuando ya tengas un curso asignado y hayas compartido tu horario.',
  sondeo_cerrado: 'El sondeo ya cerró. El administrador está decidiendo qué cursos se abren y quién los dicta.',
  cursos_en_evaluacion: 'La etapa de sugerencias aún no empieza. Mientras, arma y comparte tu horario en «Mi propuesta».'
}

const STATUS = { pendiente: 'Pendiente', aceptada: 'Aceptada', rechazada: 'No aceptada' }

function Group({ g, period, onDone }) {
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const open = period.state === 'sugerencias' && g.status === 'pendiente'

  async function decide(accept) {
    setBusy(true); setError(null)
    try { await resolveSummerSuggestions(period.id, g, accept, reply); await onDone() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="prop-card" style={{ display: 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="prop-card__title">
            {g.day_name ? `Pasar a ${g.day_name} de ${g.start} a ${g.end}` : 'Comentario'}
          </div>
          <div className="prop-card__meta">
            <strong>{g.supporters}</strong> de {g.students_in_course} alumno(s) del curso · {STATUS[g.status]}
          </div>
        </div>
      </div>
      {g.comments?.length > 0 && (
        <ul style={{ margin: '8px 0 0 18px', fontSize: 14 }}>
          {g.comments.slice(0, 5).map((c, i) => <li key={i}>«{c}»</li>)}
          {g.comments.length > 5 && <li className="u-muted">y {g.comments.length - 5} más…</li>}
        </ul>
      )}
      {g.teacher_reply && <p className="u-muted" style={{ fontSize: 13, margin: '8px 0 0' }}>Tu respuesta: {g.teacher_reply}</p>}
      {open && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ flex: 1, minWidth: 200 }} placeholder="Respuesta para los alumnos (opcional)"
            value={reply} onChange={e => setReply(e.target.value)} disabled={busy} maxLength={500} />
          <Button size="sm" variant="primary" disabled={busy} onClick={() => decide(true)}>Aceptar</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide(false)}>No aceptar</Button>
        </div>
      )}
      {error && <div className="alert alert--error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  )
}

/* Verano: sugerencias de los alumnos sobre el horario que el docente compartió */
export default function SummerSuggestions({ period }) {
  const [groups, setGroups] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load() {
    try { setGroups(await getSummerSuggestionGroups(period.id)) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { load() }, [period.id])

  if (busy) return <Spinner label="Cargando sugerencias…" />
  if (error) return <div className="alert alert--error">{error}</div>

  const byCourse = groups.reduce((m, g) => ((m[g.course_code] ??= { name: g.course_name, items: [] }).items.push(g), m), {})

  return (
    <Card title="Sugerencias de los alumnos">
      <p className="u-muted" style={{ fontSize: 13, marginBottom: 12 }}>
        Los alumnos ven el horario que compartiste y pueden sugerir otro día u hora. Las sugerencias iguales se juntan.
        Tú decides: si aceptas una, cambia tu horario en «Mi propuesta» y vuelve a compartirlo.
      </p>
      {period.state !== 'sugerencias' && (
        <div className="alert alert--info">
          {STAGE_NOTE[period.state] ?? 'La etapa de sugerencias ya terminó.'}
        </div>
      )}
      {groups.length === 0 ? (
        <EmptyState icon="📬" title="Sin sugerencias por ahora" description={STAGE_NOTE[period.state] || period.state === 'sugerencias' ? 'Cuando los alumnos envíen sugerencias, aparecerán aquí.' : 'No recibiste sugerencias en esta etapa.'} />
      ) : Object.entries(byCourse).map(([code, c]) => (
        <div key={code} style={{ marginBottom: 16 }}>
          <h4 style={{ margin: '0 0 8px' }}><CourseTitle name={c.name} code={code} /></h4>
          {c.items.map((g, i) => <Group key={i} g={g} period={period} onDone={load} />)}
        </div>
      ))}
    </Card>
  )
}
