import { DAY_NAMES } from '../../shared/schedule/days'

const DAYS = DAY_NAMES.slice(0, 6) // lunes a sábado
const HOURS = Array.from({ length: 15 }, (_, i) => 7 + i) // 7:00 a 21:00

const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0) }

/* Mapa de calor: cuántos alumnos piden cada día y hora.
   groups: [{ proposed_day: 'Lunes', proposed_start: '08:00', proposed_end: '10:00', demand_count }] */
export default function Heatmap({ groups }) {
  const grid = DAYS.map(() => HOURS.map(() => 0))
  for (const g of groups) {
    const d = DAYS.indexOf(g.proposed_day)
    if (d < 0 || !g.proposed_start || !g.proposed_end) continue
    const s = toMin(g.proposed_start), e = toMin(g.proposed_end)
    HOURS.forEach((h, i) => { if (h * 60 < e && (h + 1) * 60 > s) grid[d][i] += g.demand_count ?? 1 })
  }
  const max = Math.max(1, ...grid.flat())
  const total = groups.reduce((a, g) => a + (g.proposed_day ? (g.demand_count ?? 1) : 0), 0)

  if (total === 0) {
    return <p className="u-muted" style={{ margin: 0 }}>Todavía no hay pedidos de cambio de día u hora.</p>
  }

  return (
    <div className="heatmap">
      <div className="heatmap__grid" style={{ gridTemplateColumns: `var(--hm-hour, 64px) repeat(${DAYS.length}, minmax(0, 1fr))` }}>
        <div />
        {DAYS.map(d => <div key={d} className="heatmap__day"><span className="heatmap__long">{d}</span><span className="heatmap__short">{d.slice(0, 3)}</span></div>)}
        {HOURS.map((h, i) => (
          <div key={h} className="heatmap__row" style={{ display: 'contents' }}>
            <div className="heatmap__hour">{String(h).padStart(2, '0')}:00</div>
            {DAYS.map((d, j) => {
              const v = grid[j][i]
              const a = v / max
              return (
                <div key={d} className="heatmap__cell" title={`${d} ${h}:00 · ${v} pedido(s)`}
                  style={{ '--a': a, background: v ? `rgba(155, 114, 203, ${0.12 + a * 0.78})` : undefined }}>
                  {v > 0 ? v : ''}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <div className="heatmap__scale">
        <span>Menos pedido</span><span className="heatmap__bar" /><span>Más pedido</span>
      </div>
    </div>
  )
}
