// Gráfico de dona en SVG, sin librerías. data: [{ label, value, color }]
export default function Donut({ data, size = 220, thickness = 34, centerLabel, centerValue }) {
  const total = data.reduce((a, d) => a + d.value, 0)
  const r = (size - thickness) / 2
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <div className="chart-donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
        aria-label={data.map(d => `${d.label}: ${d.value}`).join(', ')}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-muted-bg)" strokeWidth={thickness} />
        {total > 0 && data.map(d => {
          const len = (d.value / total) * c
          const el = (
            <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none"
              stroke={d.color} strokeWidth={thickness}
              strokeDasharray={`${Math.max(len - 2, 0)} ${c}`} strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`} strokeLinecap="butt" />
          )
          offset += len
          return el
        })}
        <text x="50%" y="48%" textAnchor="middle" className="chart-donut__value">{centerValue ?? total}</text>
        <text x="50%" y="60%" textAnchor="middle" className="chart-donut__label">{centerLabel}</text>
      </svg>
      <ul className="chart-legend">
        {data.map(d => (
          <li key={d.label}>
            <span className="chart-legend__dot" style={{ background: d.color }} />
            <span className="chart-legend__label">{d.label}</span>
            <strong>{d.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}
