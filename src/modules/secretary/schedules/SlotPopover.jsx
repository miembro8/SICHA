import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Button from '../../../components/Button'
import { prettyCourseName } from '../../../shared/courseName'

const hhmm = t => String(t ?? '').slice(0, 5)

/* Tarjetita del bloque tocado en «Vista semanal»: quitarlo pide un segundo toque */
export default function SlotPopover({ block, anchor, onRemove, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ top: anchor.y, left: anchor.x })

  // Cerrar con Esc o clic afuera
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [onClose])

  // Mantener la tarjeta dentro de la pantalla
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight, m = 12
    let left = anchor.x + m, top = anchor.y - 20
    if (left + w > window.innerWidth - m) left = Math.max(m, anchor.x - w - m)
    if (top + h > window.innerHeight - m) top = Math.max(m, window.innerHeight - h - m)
    setPos({ top, left })
  }, [anchor.x, anchor.y])

  const name = prettyCourseName(block.courseName) || block.courseCode
  return (
    <div ref={ref} className="slot-pop" style={{ top: pos.top, left: pos.left }} role="dialog" aria-label={`Bloque de ${name}`}>
      <div className="slot-pop__name" style={{ borderLeftColor: block.color }}>
        {name}
        <span className="slot-pop__meta">{[block.courseCode, block.groupLabel].filter(Boolean).join(' · ')}</span>
      </div>
      <div>
        <strong>{block.day} {hhmm(block.start)}–{hhmm(block.end)}</strong>
        <span className="slot-pop__meta">{[block.category, block.classroom].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="slot-pop__actions">
        <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button size="sm" variant="danger" onClick={onRemove}>Quitar bloque</Button>
      </div>
    </div>
  )
}
