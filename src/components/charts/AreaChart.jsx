// Curva acumulada en SVG. points: [{ label, value }] ya ordenados.
export default function AreaChart({ points, height = 220, valueLabel = '' }) {
  const W = 640, H = height, P = { l: 40, r: 16, t: 16, b: 32 }
  if (!points.length) return null
  const max = Math.max(...points.map(p => p.value), 1)
  const n = points.length
  const x = i => P.l + (n === 1 ? (W - P.l - P.r) / 2 : (i / (n - 1)) * (W - P.l - P.r))
  const y = v => P.t + (1 - v / max) * (H - P.t - P.b)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ')
  const area = `${line} L${x(n - 1)},${H - P.b} L${x(0)},${H - P.b} Z`
  const ticks = [0, Math.round(max / 2), max]
  const every = Math.max(1, Math.ceil(n / 7))
  return (
    <svg className="chart-area" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
      aria-label={`${valueLabel}: ${points.map(p => `${p.label} ${p.value}`).join(', ')}`}>
      <defs>
        <linearGradient id="area-stroke" x1="0" x2="1">
          <stop offset="0%" stopColor="#4285F4" /><stop offset="50%" stopColor="#9B72CB" /><stop offset="100%" stopColor="#D96570" />
        </linearGradient>
        <linearGradient id="area-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#9B72CB" stopOpacity=".28" /><stop offset="100%" stopColor="#4285F4" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map(t => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--c-border)" strokeDasharray="3 4" />
          <text x={P.l - 8} y={y(t) + 4} textAnchor="end" className="chart-axis">{t}</text>
        </g>
      ))}
      <path d={area} fill="url(#area-fill)" />
      <path d={line} fill="none" stroke="url(#area-stroke)" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.value)} r="4" fill="var(--c-surface)" stroke="#9B72CB" strokeWidth="2" vectorEffect="non-scaling-stroke">
            <title>{`${p.label}: ${p.value}`}</title>
          </circle>
          {i % every === 0 || i === n - 1
            ? <text x={x(i)} y={H - 10} textAnchor="middle" className="chart-axis">{p.label}</text> : null}
        </g>
      ))}
    </svg>
  )
}
