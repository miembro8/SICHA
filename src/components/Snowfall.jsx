import { CHRISTMAS } from '../config/season'
import './Snowfall.css'

// Nieve suave, solo decorativa (no bloquea clics). Se apaga con "reducir movimiento".
const FLAKES = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  size: 3 + ((i * 7) % 5),
  delay: -((i * 13) % 20),
  dur: 14 + ((i * 11) % 12),
  drift: ((i % 2) ? 1 : -1) * (10 + (i * 5) % 30)
}))

export default function Snowfall() {
  if (!CHRISTMAS) return null
  return (
    <div className="snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span key={i} className="snow__flake" style={{
          left: `${f.left}%`, width: f.size, height: f.size,
          animationDelay: `${f.delay}s`, animationDuration: `${f.dur}s`, '--drift': `${f.drift}px`
        }} />
      ))}
    </div>
  )
}
