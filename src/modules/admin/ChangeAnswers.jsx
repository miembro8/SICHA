import { useEffect, useState } from 'react'
import { getChangeAnswers } from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'

const ANSWERS = [
  { key: 'cambio',        title: 'Pasaron a otro curso' },
  { key: 'no_lleva',      title: 'Decidieron no llevar otro' },
  { key: 'sin_respuesta', title: 'Todavía no responden', closedTitle: 'No respondieron' }
]

const fmt = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }).replace(/\.$/, '')   // sin el punto de «p. m.»: lo pone la frase

/* Plazo para cambiar: qué decidió cada alumno de un curso que no se abrió.
   `refreshKey` cambia con la demanda, para volver a consultar. */
export default function ChangeAnswers({ period, refreshKey }) {
  const [rows, setRows] = useState([])
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    getChangeAnswers(period.id).then(
      r => { if (alive) { setRows(r); setError(null) } },
      e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, refreshKey, tick])

  if (error) return <div className="alert alert--error">{error}</div>
  if (rows.length === 0) return null

  const isOpen = period.current_state === 'cursos_confirmados' && period.change_closes_at && new Date(period.change_closes_at) > new Date()
  return (
    <Card title="Alumnos de cursos que no se abren"
      actions={<Button size="sm" variant="ghost" onClick={() => setTick(t => t + 1)}>Actualizar</Button>}>
      <p className="admin__muted">
        {isOpen ? `Pueden responder hasta el ${fmt(period.change_closes_at)}.` : 'El plazo para cambiar de curso ya cerró.'}
        {' '}Quien no responde se queda sin el curso que no se abrió.
      </p>
      <div className="change-answers">
        {ANSWERS.map(a => {
          const list = rows.filter(r => r.answer === a.key)
          return (
            <details key={a.key}>
              <summary><strong>{list.length}</strong> {isOpen ? a.title : a.closedTitle ?? a.title}</summary>
              {list.length === 0 ? <p className="admin__muted">Ninguno.</p> : (
                <ul>
                  {list.map(r => (
                    <li key={r.student_id}>
                      <strong>{r.student_name}</strong> <span className="admin__muted">{r.student_code}</span>
                      <div className="admin__muted">
                        No se abre: {r.dropped}.{r.new_courses && ` Pasó a: ${r.new_courses}.`}{r.answered_at && ` Respondió el ${fmt(r.answered_at)}.`}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          )
        })}
      </div>
    </Card>
  )
}
