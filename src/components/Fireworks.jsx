import { SEASON } from '../config/season'
import './Fireworks.css'

// Fuegos artificiales para los paneles negros en Año Nuevo. El panel debe ser
// position: relative con overflow: hidden. Con "reducir movimiento" quedan fijos.
const BURSTS = [
  { x: 62, y: 26, size: 170, color: '#F5D06A', delay: 0 },
  { x: 84, y: 38, size: 130, color: '#8AB4F8', delay: 1.6 },
  { x: 46, y: 16, size: 110, color: '#C9A7EB', delay: 3.1 }
]
const RAYS = Array.from({ length: 16 }, (_, i) => i * 22.5)

export default function Fireworks() {
  if (SEASON?.key !== 'anio-nuevo') return null
  return (
    <div className="fireworks" aria-hidden="true">
      {BURSTS.map((b, i) => (
        <svg key={i} className="fireworks__burst" viewBox="-50 -50 100 100" style={{
          left: `${b.x}%`, top: `${b.y}%`, width: b.size, height: b.size, color: b.color, animationDelay: `${b.delay}s`
        }}>
          {RAYS.map((a, r) => {
            const end = r % 2 ? 34 : 45
            return (
              <g key={a} transform={`rotate(${a})`}>
                <line x1="14" x2={end - 4} y1="0" y2="0" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity=".55" />
                <circle cx={end} cy="0" r="1.5" fill="currentColor" />
              </g>
            )
          })}
        </svg>
      ))}
    </div>
  )
}
