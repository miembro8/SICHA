import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../../../services/supabase'
import { getDemand } from '../../../../services/summer.service'

export default function DemandPanel({ periodId, title = 'Demanda en vivo' }) {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const debounceRef = useRef(null)

  async function load() {
    try {
      const data = await getDemand(periodId)
      setRows(data.filter(r => r.interested_count > 0))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!periodId) return
    load()

    const channel = supabase
      .channel(`demand-${periodId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'summer_demand_counts', filter: `period_id=eq.${periodId}` },
        () => {
          // Debounce: agrupar ráfagas de cambios en una sola recarga
          if (debounceRef.current) clearTimeout(debounceRef.current)
          debounceRef.current = setTimeout(load, 1500)
        }
      )
      .subscribe()

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      supabase.removeChannel(channel)
    }
  }, [periodId])

  if (busy) {
    return (
      <div className="demand-panel">
        <h3 className="demand-panel__title">{title}</h3>
        <div className="u-muted" style={{ fontSize: 13 }}>Cargando…</div>
      </div>
    )
  }

  const maxCount = Math.max(...rows.map(r => r.interested_count), 1)

  return (
    <div className="demand-panel">
      <h3 className="demand-panel__title">
        {title}
        <span className="demand-panel__live">● en vivo</span>
      </h3>

      {rows.length === 0 ? (
        <div className="u-muted" style={{ fontSize: 13, padding: '20px 0' }}>
          Aún no hay cursos con demanda registrada.
        </div>
      ) : (
        <div className="demand-panel__list">
          {rows.map(r => {
            const isLow  = r.is_low
            const isFull = r.is_full
            const width  = Math.min(100, (r.interested_count / maxCount) * 100)
            return (
              <div key={r.course_id} className="demand-panel__row">
                <div className="demand-panel__course">
                  <strong>{r.code}</strong>
                  <span>{r.name} · mín. {r.threshold}</span>
                </div>
                <div className="demand-panel__track">
                  <div
                    className={`demand-panel__fill ${isLow ? 'is-low' : 'is-ok'}`}
                    style={{ width: `${width}%` }}
                  />
                </div>
                <div className="demand-panel__count">
                  {r.interested_count}
                  {isFull && <span className="demand-panel__badge is-full">Agotado</span>}
                  {!isFull && isLow && <span className="demand-panel__badge is-low">Riesgo</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="demand-panel__legend">
        <span className="demand-panel__legend-dot is-low" /> Por debajo del mínimo del curso → podría no abrirse
        <br />
        <span className="demand-panel__legend-dot is-ok" /> Mínimo alcanzado → se puede abrir
      </div>
    </div>
  )
}
