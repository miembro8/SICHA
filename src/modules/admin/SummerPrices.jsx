import CourseName from '../../components/CourseName'
import { useEffect, useState } from 'react'
import Card from '../../components/Card'
import Button from '../../components/Button'
import { prettyCourseName } from '../../shared/courseName'
import { soles } from '../student/summer/shared/price'

/* Campo numérico que guarda con su botón solo si cambió. Vacío = todavía no definido. */
function NumberField({ value, step, label, onSave }) {
  const [text, setText] = useState(value ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => { setText(value ?? '') }, [value])
  const changed = String(text) !== String(value ?? '')

  async function save() {
    const n = text === '' ? null : Number(text)
    if (n !== null && !(n > 0)) { setError('Ingresa un número mayor que 0'); return }
    setBusy(true); setError(null)
    try { await onSave(n) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <span>
      <span className="admin__row" style={{ display: 'inline-flex' }}>
        <input className="form-input" type="number" min="0" step={step} style={{ width: 100 }} aria-label={label}
          value={text} disabled={busy} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && changed) save() }} />
        {changed && <Button size="sm" variant="primary" disabled={busy} onClick={save}>Guardar</Button>}
      </span>
      {error && <span className="alert alert--error" style={{ display: 'block', marginTop: 4 }}>{error}</span>}
    </span>
  )
}

/* Precio estimado por alumno: C = 8 · N · H · grupos / A
   N = horas por semana, H = costo de la hora dictada, A = total de alumnos del curso.
   Con dos grupos se pagan los dos. */
export default function SummerPrices({ showCommitment, rows, hourCost, locked, onHourCost, onHours }) {
  return (
    <Card title="Precio por alumno">
      <p className="admin__muted" style={{ marginTop: 0 }}>
        Precio = 8 semanas × horas por semana × costo de la hora × grupos ÷ total de alumnos. Con dos grupos se pagan los dos.{' '}
        {locked
          ? 'El costo de la hora ya no cambia. El precio queda fijo cuando cierra la confirmación final.'
          : 'Cambia con el sondeo y queda fijo cuando cierra la confirmación final. Los alumnos lo ven cuando el curso ya tiene sus horas y el costo de la hora; mientras tanto les sale «todavía no disponible».'}
      </p>
      <div className="form-row">
        <label className="form-label">Costo de la hora dictada (S/)</label>
        {locked
          ? <strong>{hourCost != null ? soles(hourCost) : 'Sin definir'}</strong>
          : <NumberField value={hourCost} step="0.01" label="Costo de la hora dictada en soles" onSave={onHourCost} />}
      </div>
      {rows.length === 0 ? (
        <p className="admin__muted">Cuando abras un curso podrás poner aquí sus horas por semana.</p>
      ) : (
        <div className="admin__table">
          <table className="tbl">
            <thead>
              <tr><th>Curso</th><th>Horas por semana</th><th>Grupos</th>{showCommitment && <><th>Sí o sí</th><th>Opcional</th></>}<th>Total de alumnos</th><th>Monto total</th><th>Precio por alumno</th></tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.course_id}>
                  <td><strong><CourseName name={r.name} code={r.code} /></strong><div className="admin__muted">{r.code}</div></td>
                  <td data-label="Horas por semana">
                    {locked
                      ? (r.weekly_hours ?? '—')
                      : <NumberField value={r.weekly_hours} step="0.5" label={`Horas por semana de cada grupo de ${prettyCourseName(r.name) || r.code}`}
                          onSave={v => onHours(r.course_id, v)} />}
                  </td>
                  <td data-label="Grupos">{r.open_groups ?? 1}</td>
                  {showCommitment && <><td data-label="Sí o sí">{r.sure}</td><td data-label="Opcional">{r.optional}</td></>}
                  <td data-label="Total de alumnos">{r.interested}</td>
                  <td data-label="Monto total">{r.price_total != null ? soles(r.price_total) : '—'}</td>
                  <td data-label="Precio por alumno"><strong>{r.price_per_student != null ? soles(r.price_per_student) : '—'}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
