import './Confetti.css'

// Confeti suave, solo decorativo (no bloquea clics). Se apaga con "reducir movimiento".
const COLORS = ['#E3B341', '#F5D98B', '#4285F4', '#B8BEC9', '#9B72CB']
const PIECES = Array.from({ length: 26 }, (_, i) => ({
  left: (i * 37 + 5) % 100,
  width: 5 + ((i * 7) % 4),
  height: i % 4 === 0 ? 6 : 9 + ((i * 5) % 5),
  round: i % 4 === 0,
  color: COLORS[i % COLORS.length],
  delay: -((i * 13) % 20),
  dur: 13 + ((i * 11) % 11),
  spin: 2.5 + ((i * 3) % 4),
  drift: ((i % 2) ? 1 : -1) * (14 + (i * 5) % 34)
}))

export default function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {PIECES.map((p, i) => (
        <span key={i} className="confetti__fall" style={{
          left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, '--drift': `${p.drift}px`
        }}>
          <span className="confetti__piece" style={{
            width: p.round ? p.height : p.width, height: p.height, background: p.color,
            borderRadius: p.round ? '50%' : 1, animationDuration: `${p.spin}s`
          }} />
        </span>
      ))}
    </div>
  )
}
