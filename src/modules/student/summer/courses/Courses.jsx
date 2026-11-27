import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { getConfirmedCourses } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'

export default function Courses() {
  const { period } = useOutletContext()
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    (async () => {
      try { setRows(await getConfirmedCourses(period.id)) }
      finally { setBusy(false) }
    })()
  }, [period.id])

  if (busy) return <Spinner label="Cargando cursos confirmados…" />

  if (rows.length === 0) {
    return (
      <Card title="Confirmación de cursos">
        <EmptyState
          icon="📚"
          title="Cursos aún no confirmados"
          description="La secretaría todavía no ha publicado la lista oficial de cursos del ciclo."
        />
      </Card>
    )
  }

  return (
    <Card title="Cursos confirmados para el verano">
      <p className="summer__hint">
        Estos son los cursos que se abrirán oficialmente. El horario se publicará en el siguiente paso.
      </p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Ciclo</th>
            <th>Código</th>
            <th>Curso</th>
            <th style={{ textAlign: 'right' }}>Secciones</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <td>{r.courses?.cycle}</td>
              <td><strong>{r.courses?.code}</strong></td>
              <td>{r.courses?.name}</td>
              <td style={{ textAlign: 'right' }}>{r.sections_count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
