import { useState } from 'react'
import Button from '../../components/Button'
import { confirmSignature } from '../../services/admin.service'
import { prettyPersonName } from '../../shared/personName'

/* Eligieron el curso cuando ya tenía carta: no cuentan hasta que el admin registra su firma.
   Pide confirmar porque el alumno queda fijo y no se puede deshacer. */
export default function UnsignedStudents({ periodId, courseId, students, onDone }) {
  const [asking, setAsking] = useState(null)   // id del alumno por confirmar
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function confirm(id) {
    setBusy(true); setError(null)
    try { await confirmSignature(periodId, courseId, id); setAsking(null) }
    catch (e) { setError(e.message) }
    try { await onDone() } catch (e) { setError(e.message) }
    setBusy(false)
  }

  return (
    <div className="admin__letter is-missing">
      <strong>{students.length === 1 ? 'Falta que firme 1 alumno' : `Falta que firmen ${students.length} alumnos`}</strong>
      <span>No cuentan para el total ni el precio. Si no firman antes de que cierre el sondeo 2, salen del curso.</span>
      <ul className="admin__unsigned">
        {students.map(s => (
          <li key={s.id}>
            <span>{prettyPersonName(s.full_name)} <span className="admin__muted">{s.code}</span></span>
            {asking === s.id ? (
              <>
                <span>¿Ya tienes su firma? Quedará fijo en el curso.</span>
                <span className="admin__unsigned-actions">
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => confirm(s.id)}>Sí, firmó</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(null)}>Cancelar</Button>
                </span>
              </>
            ) : (
              <Button size="sm" variant="ghost" disabled={busy} aria-label={`Ya firmó ${prettyPersonName(s.full_name)}`}
                onClick={() => { setError(null); setAsking(s.id) }}>Ya firmó</Button>
            )}
          </li>
        ))}
      </ul>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
    </div>
  )
}
