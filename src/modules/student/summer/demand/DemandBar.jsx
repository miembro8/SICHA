import { useState } from 'react'

export default function DemandBar({ row, maxCount }) {
  const [hover, setHover] = useState(false)
  const isLow  = row.interested_count < 15
  const isFull = row.is_full
  const width  = Math.min(100, (row.interested_count / maxCount) * 100)

  const barCls = isLow ? 'is-low' : 'is-ok'

  return (
    <div
      className="demand__bar"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="demand__course-name">
        <strong>{row.code} — {row.name}</strong>
        <span>Ciclo {row.cycle} · {row.department_name ?? '—'}</span>
      </div>

      <div className="demand__track">
        <div className={`demand__fill ${barCls}`} style={{ width: `${width}%` }} />
      </div>

      <div className="demand__count">
        {row.interested_count}
        {isFull && <span className="demand__badge is-full">Agotado</span>}
        {!isFull && (
          <span className={`demand__badge ${barCls}`}>
            {row.sections_projected} secc.
          </span>
        )}
      </div>

      {hover && (
        <div className="demand__tooltip">
          <strong>{row.code} · {row.name}</strong>
          <div>Interesados: <b>{row.interested_count}</b></div>
          <div>Secciones proyectadas: <b>{row.sections_projected}</b></div>
          <div>Vacantes disponibles: <b>{row.available_slots} / 80</b></div>
          {isFull && <div style={{ color:'#FFB4B4', marginTop: 4 }}>
            Se agotaron las vacantes para este curso.
          </div>}
        </div>
      )}
    </div>
  )
}
