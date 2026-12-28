import CourseName from '../../../../components/CourseName'
import { useEffect, useState } from 'react'
import { getConfirmedCourses } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'

export default function ConfirmedCoursesView({ period }) {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    (async () => {
      try { setRows(await getConfirmedCourses(period.id)) }
      finally { setBusy(false) }
    })()
  }, [period.id])

  if (busy) return <Spinner />

  if (rows.length === 0) {
    return (
      <Card title="Confirmación de cursos">
        <EmptyState
          icon="📚"
          title="Cursos aún no confirmados"
          description="La secretaría todavía no ha publicado la lista oficial."
        />
      </Card>
    )
  }

  return (
    <Card title="Cursos confirmados para el verano">
      <div className="alert alert--success">
        Los siguientes cursos se abrirán oficialmente. Los horarios se publicarán en el siguiente paso.
      </div>

      <table className="tbl" style={{ marginTop: 12 }}>
        <thead>
          <tr>
            <th>Créditos</th>
            <th>Código</th>
            <th>Curso</th>
            <th style={{ textAlign: 'right' }}>Grupos</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <td data-label="Créditos">{r.courses?.credits}</td>
              <td className="u-muted">{r.courses?.code}</td>
              <td><strong><CourseName name={r.courses?.name} code={r.courses?.code} /></strong></td>
              <td data-label="Grupos" style={{ textAlign: 'right' }}>{r.sections_count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
