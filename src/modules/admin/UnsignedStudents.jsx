import { useState } from 'react'
import Button from '../../components/Button'
import { confirmSignature } from '../../services/admin.service'
import { CONTACT_EMAIL } from '../../config/contact'
import { prettyPersonName } from '../../shared/personName'

/* Eligieron el curso cuando ya tenía carta: no cuentan hasta que el admin recibe la carta completa que los incluye.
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
      <strong>{students.length === 1 ? 'Falta 1 alumno en la carta' : `Faltan ${students.length} alumnos en la carta`}</strong>
      <span>No cuentan para el total ni el precio. Cada uno debe enviar la carta completa con su nombre a {CONTACT_EMAIL} antes de que cierre el sondeo 2; si no, sale del curso.</span>
      <ul className="admin__unsigned">
        {students.map(s => (
          <li key={s.id}>
            <span>{prettyPersonName(s.full_name)} <span className="admin__muted">{s.code}</span></span>
            {asking === s.id ? (
              <>
                <span>¿Llegó al correo la carta completa con su nombre y los demás? Quedará fijo en el curso.</span>
                <span className="admin__unsigned-actions">
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => confirm(s.id)}>Sí, está</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(null)}>Cancelar</Button>
                </span>
              </>
            ) : (
              <Button size="sm" variant="ghost" disabled={busy} aria-label={`Ya está en la carta: ${prettyPersonName(s.full_name)}`}
                onClick={() => { setError(null); setAsking(s.id) }}>Ya está en la carta</Button>
            )}
          </li>
        ))}
      </ul>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
    </div>
  )
}
