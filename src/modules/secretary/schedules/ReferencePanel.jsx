export default function ReferencePanel({ items }) {
  if (!items || items.length === 0) {
    return (
      <p className="u-muted" style={{ fontSize: 13 }}>
        No hay horario de referencia del periodo anterior de este docente.
      </p>
    )
  }

  return (
    <div style={{
      border: '1px solid var(--c-border)',
      borderRadius: 'var(--r-sm)',
      maxHeight: 260, overflowY: 'auto'
    }}>
      {items.map(r => (
        <div key={r.id} className="ref-item">
          <div className="ref-item__head">{r.course_name}</div>
          <div className="ref-item__meta">
            {r.day_of_week} {String(r.start_time).slice(0,5)}–{String(r.end_time).slice(0,5)}
            {' · '}{r.category}
            {r.classroom_name && ` · ${r.classroom_name}`}
            {r.class_code && ` · Sec. ${r.class_code}`}
          </div>
        </div>
      ))}
    </div>
  )
}
