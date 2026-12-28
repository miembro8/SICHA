import { useEffect, useState } from 'react'
import { getCourseStudents } from '../../services/admin.service'
import Button from '../../components/Button'
import { prettyCourseName } from '../../shared/courseName'
import { prettyPersonName } from '../../shared/personName'
import '../approvals/approvals.css'

/* Curso bajo el mínimo: recuerda la carta y muestra a los alumnos marcados para compararlos con ella.
   `teachers`: docentes asignados; sin docente no hay carta (el horario y el precio pueden faltar).
   `onOpen`: abrir sin carta (solo si todavía no está abierto). `onLetter(ids)`: abrir, si hace falta, y marcar la carta. */
export default function LetterDialog({ periodId, course, min, teachers, isOpen, onOpen, onLetter, onClose }) {
  const [students, setStudents] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const name = prettyCourseName(course.name) || course.code

  const load = () => getCourseStudents(periodId, course.course_id).then(setStudents, e => { setStudents([]); setError(e.message) })
  useEffect(() => { load() }, [periodId, course.course_id])

  async function run(action) {
    setBusy(true); setError(null)
    try { await action(); onClose() }
    // Si la lista cambió mientras la comparaba, se vuelve a mostrar la de ahora
    catch (e) { await load(); setError(e.message); setBusy(false) }
  }

  const n = students?.length ?? 0
  const extra = n > 0 && n < min ? Math.round((min / n - 1) * 100) : 0
  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal letter-dialog" role="dialog" aria-modal="true" aria-labelledby="letter-title" onClick={e => e.stopPropagation()}>
        <h3 className="modal__title" id="letter-title">
          {isOpen ? `¿Ya tienes la carta de ${name}?` : `¿Abrir ${name} con menos de ${min} alumnos?`}
        </h3>
        <p className="modal__hint">
          El mínimo es {min}. {isOpen ? 'Para que no se cierre' : 'Para abrirlo así'} necesitas una carta en la que los alumnos acuerdan llevar el curso.
        </p>
        <p className="modal__hint">
          <strong>Docente:</strong> {teachers.length ? teachers.join(' y ') : 'falta asignarlo. Sin docente no se puede marcar la carta.'}
        </p>
        {extra > 0 && (
          <div className="alert alert--warning">
            El costo se divide entre menos alumnos: con {n} en lugar de {min}, cada uno pagaría {extra} % más.
          </div>
        )}
        {!students ? <p className="admin__muted">Cargando a los alumnos…</p> : n === 0 ? (
          <p className="admin__muted">Todavía ningún alumno tiene marcado este curso.</p>
        ) : (
          <>
            <p className="modal__hint"><strong>{n === 1 ? 'Este alumno debe estar' : `Estos ${n} alumnos deben estar`} en la carta, y nadie más.</strong></p>
            <ol className="letter-list">
              {students.map(s => <li key={s.id}>{prettyPersonName(s.full_name)} <span className="admin__muted">{s.code}</span></li>)}
            </ol>
            <p className="modal__hint">
              Al confirmar, quedan fijos: ya no podrán quitar el curso ni retirarse, y SICHA no lo cerrará por falta de alumnos.
              Si alguien no está en la carta, primero tiene que desmarcar el curso.
              Quien lo elija después no contará hasta que llegue al correo del tercio la carta completa con su nombre y lo confirmes.
            </p>
          </>
        )}
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        <div className="modal__actions">
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
          {!isOpen && <Button variant="ghost" disabled={busy} onClick={() => run(onOpen)}>Abrir sin carta todavía</Button>}
          <Button disabled={busy || n === 0 || teachers.length === 0} onClick={() => run(() => onLetter(students.map(s => s.id)))}>
            {busy ? 'Guardando…' : isOpen ? 'La carta coincide' : 'La carta coincide, abrir'}
          </Button>
        </div>
      </div>
    </div>
  )
}
