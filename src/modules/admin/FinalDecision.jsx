import { useEffect, useState } from 'react'
import LetterTag from '../../components/LetterTag'
import { getFinalPreview } from '../../services/admin.service'

const GROUPS = [
  { outcome: 'falta_resolver', title: 'Falta resolver' },
  { outcome: 'se_abre',       title: 'Se abren' },
  { outcome: 'no_se_abre',    title: 'No se abren' }
]

/* Al cerrar el sondeo 2: qué cursos se abren, cuáles no y por qué.
   onResult: null mientras revisa; `direct` si todos los elegidos se abren y no hace falta el plazo para cambiar. */
export default function FinalDecision({ period, onResult }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setRows(null); setError(null)
    getFinalPreview(period.id).then(r => alive && setRows(r), e => alive && setError(e.message))
    return () => { alive = false }
  }, [period])

  const of = outcome => (rows ?? []).filter(r => r.outcome === outcome)
  const blocked = of('falta_resolver').length > 0
  const affected = of('no_se_abre').filter(r => r.interested > 0)
  const direct = !blocked && affected.length === 0 && of('se_abre').length > 0
  useEffect(() => {
    onResult(rows && {
      ready: !blocked, direct, affected,
      // Sin ningún curso abierto no hay a cuál pasar, así que el plazo no hace falta
      needsChange: affected.length > 0 && rows.some(r => r.outcome === 'se_abre'), opens: rows.filter(r => r.outcome === 'se_abre')
    })
  }, [rows, onResult])

  if (error) return <div className="alert alert--error">{error}</div>
  if (!rows) return <span className="admin__muted">Revisando qué cursos se abren…</span>

  return (
    <div className="final-decision">
      <strong>{direct ? 'Todos los cursos elegidos se abren. Nadie necesita cambiar.' : 'Así quedarían los cursos:'}</strong>
      {rows.length === 0 && <p>No hay cursos con votos ni abiertos.</p>}
      {rows.length > 0 && of('se_abre').length === 0 && !blocked && <div className="alert alert--warning">No se abriría ningún curso.</div>}
      {GROUPS.map(g => of(g.outcome).length > 0 && (
        <section key={g.outcome}>
          <h4>{g.title} ({of(g.outcome).length})</h4>
          <ul>
            {of(g.outcome).map(r => (
              <li key={r.course_id}>
                <strong>{r.course_name}</strong> · {g.outcome === 'no_se_abre' ? `${r.interested} de ${r.min_interested} alumnos` : `${r.interested} alumnos (mínimo ${r.min_interested})`} {r.has_letter && <LetterTag />}
                <div className="admin__muted">{r.reason}{r.teachers && g.outcome === 'se_abre' && `. Docente: ${r.teachers}`}</div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {blocked && <div className="alert alert--warning">Completa lo que falta o descarta el curso en «Verano: demanda». Los horarios los comparte la secretaría.</div>}
    </div>
  )
}
