import { useEffect, useState } from 'react'
import { getChangeAnswers } from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import { shortDate } from './localDate'

const ANSWERS = [
  { key: 'cambio',        title: 'Pasaron a otro curso' },
  { key: 'no_lleva',      title: 'Decidieron no llevar otro' },
  { key: 'sin_respuesta', title: 'Todavía no responden', closedTitle: 'No respondieron' }
]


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
  const lists = ANSWERS.map(a => ({ ...a, list: rows.filter(r => r.answer === a.key) }))
  const detail = (
    <div className="change-answers">
      {lists.map(({ key, title, closedTitle, list }) => (
        <details key={key}>
          <summary><strong>{list.length}</strong> {isOpen ? title : closedTitle ?? title}</summary>
          {list.length === 0 ? <p className="admin__muted">Ninguno.</p> : (
            <ul>
              {list.map(r => (
                <li key={r.student_id}>
                  <strong>{r.student_name}</strong> <span className="admin__muted">{r.student_code}</span>
                  <div className="admin__muted">
                    No se abre: {r.dropped}.{r.new_courses && ` Pasó a: ${r.new_courses}.`}{r.answered_at && ` Respondió el ${shortDate(r.answered_at)}.`}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
    </div>
  )

  // Cerrado el plazo ya no hay nada que hacer aquí: queda en una línea
  if (!isOpen) {
    const count = key => lists.find(l => l.key === key).list.length
    return (
      <details className="change-closed">
        <summary>
          <strong>Plazo para cambiar de curso, cerrado:</strong> pasaron a otro curso {count('cambio')}, decidieron no llevar otro {count('no_lleva')}, no respondieron {count('sin_respuesta')}.
        </summary>
        {detail}
      </details>
    )
  }

  return (
    <Card title="Plazo para cambiar de curso: quién falta responder"
      actions={<Button size="sm" variant="ghost" onClick={() => setTick(t => t + 1)}>Actualizar</Button>}>
      <p className="admin__muted">
        Son los alumnos de cursos que no se abren. Pueden responder hasta el {shortDate(period.change_closes_at)}. Si faltan muchos,
        puedes alargar el plazo en «Periodos y publicación». Quien no responde se queda sin ese curso.
      </p>
      {detail}
    </Card>
  )
}
