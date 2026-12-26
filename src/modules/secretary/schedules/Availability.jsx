import { useEffect, useState } from 'react'
import Button from '../../../components/Button'
import { DAYS } from '../../../shared/schedule/constants'

/* ¿El bloque cabe completo en las horas del docente? Dos tramos seguidos cuentan como uno */
export function isAvailable(slots, { day_of_week, start_time, end_time }) {
  let reached = start_time
  for (const s of slots.filter(s => s.day_of_week === day_of_week).sort((a, b) => a.start_time.localeCompare(b.start_time))) {
    if (s.start_time > reached) break
    if (s.end_time > reached) reached = s.end_time
  }
  return reached >= end_time
}

const order = (a, b) => DAYS.indexOf(a.day_of_week) - DAYS.indexOf(b.day_of_week) || a.start_time.localeCompare(b.start_time)

/* Días y horas que el docente le envió a la secretaría. Orientan: no impiden poner una clase fuera de ellas */
export default function Availability({ value, onSave, readOnly }) {
  const [day, setDay] = useState('Lunes')
  const [start, setStart] = useState('08:00')
  const [end, setEnd] = useState('12:00')
  const [note, setNote] = useState(value.note)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => { setNote(value.note) }, [value.note])

  async function save(next) {
    setBusy(true); setError(null)
    try { await onSave(next) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  function add(e) {
    e.preventDefault()
    if (start >= end) return setError('La hora de fin debe ser mayor que la de inicio')
    if (value.slots.some(s => s.day_of_week === day && s.start_time === start && s.end_time === end)) return setError('Esas horas ya están anotadas')
    save({ ...value, slots: [...value.slots, { day_of_week: day, start_time: start, end_time: end }].sort(order) })
  }

  return (
    <section className="avail">
      <h3 className="builder__panel-title">Disponibilidad del docente</h3>
      {value.slots.length === 0
        ? <p className="u-muted">{readOnly ? 'No se anotó.' : 'Anota los días y horas que te envió. Se verán en verde en la semana.'}</p>
        : (
          <ul className="avail__list">
            {value.slots.map(s => (
              <li key={`${s.day_of_week}-${s.start_time}-${s.end_time}`}>
                {s.day_of_week} {s.start_time}–{s.end_time}
                {!readOnly && (
                  <button type="button" className="slot-item__del" disabled={busy} aria-label={`Quitar ${s.day_of_week} ${s.start_time}–${s.end_time}`}
                    onClick={() => save({ ...value, slots: value.slots.filter(x => x !== s) })}>×</button>
                )}
              </li>
            ))}
          </ul>
        )}
      {readOnly ? (value.note && <p>{value.note}</p>) : (
        <>
          <form className="slot-form" onSubmit={add}>
            <select aria-label="Día disponible" value={day} disabled={busy} onChange={e => setDay(e.target.value)}>
              {DAYS.map(d => <option key={d}>{d}</option>)}
            </select>
            <div className="slot-form__row">
              <input aria-label="Disponible desde" type="time" value={start} disabled={busy} onChange={e => setStart(e.target.value)} />
              <input aria-label="Disponible hasta" type="time" value={end} disabled={busy} onChange={e => setEnd(e.target.value)} />
            </div>
            <Button type="submit" size="sm" variant="ghost" disabled={busy}>Anotar horas</Button>
          </form>
          <textarea rows={2} aria-label="Nota sobre el docente" placeholder="Nota: lo que recomienda el docente (opcional)"
            value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
          {note.trim() !== value.note && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => save({ ...value, note: note.trim() })}>Guardar nota</Button>
          )}
        </>
      )}
      {error && <div className="alert alert--error" style={{ margin: 0 }}>{error}</div>}
    </section>
  )
}
