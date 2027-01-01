import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Button from '../../../components/Button'
import { prettyCourseName } from '../../../shared/courseName'
import { DAYS } from '../../../shared/schedule/constants'
import { CATEGORIES, hoursError, roomText } from './slotFields'

const FIELDS = ['day_of_week', 'start_time', 'end_time', 'category', 'classroom_id']

/* Tarjetita del bloque tocado en «Vista semanal»: cambiar su día, hora, categoría o aula, o quitarlo.
   onChange(bloque) revisa las mismas reglas que al agregarlo y devuelve los motivos por los que no puede cambiar */
export default function SlotPopover({ block, slot, classrooms, anchor, onChange, onRemove, onClose }) {
  const ref = useRef(null)
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map(k => [k, slot[k] ?? ''])))
  const [blocks, setBlocks] = useState([])
  const [checking, setChecking] = useState(false)
  const set = key => e => { setForm(f => ({ ...f, [key]: e.target.value })); setBlocks([]) }
  const isSame = FIELDS.every(k => form[k] === (slot[k] ?? ''))

  async function submit(e) {
    e.preventDefault()
    const wrong = hoursError(form.start_time, form.end_time, true)
    if (wrong) return setBlocks([wrong])
    setChecking(true)
    try { setBlocks(await onChange({ ...slot, ...form, classroom_id: form.classroom_id || null })) }
    catch (err) { setBlocks([`No se pudo revisar el cambio, así que no se hizo. ${err.message}`]) }
    finally { setChecking(false) }
  }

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
  }, [anchor.x, anchor.y, blocks])

  const name = prettyCourseName(block.courseName) || block.courseCode
  return (
    <div ref={ref} className="slot-pop" style={{ top: pos.top, left: pos.left }} role="dialog" aria-label={`Bloque de ${name}`}>
      <div className="slot-pop__name" style={{ borderLeftColor: block.color }}>
        {name}
        <span className="slot-pop__meta">{[block.courseCode, block.groupLabel].filter(Boolean).join(' · ')}</span>
      </div>
      <form className="slot-form" onSubmit={submit}>
        <label>Día
          <select value={form.day_of_week} disabled={checking} onChange={set('day_of_week')}>{DAYS.map(d => <option key={d}>{d}</option>)}</select>
        </label>
        <div className="slot-form__row">
          <label>Inicio<input type="time" value={form.start_time} disabled={checking} onChange={set('start_time')} /></label>
          <label>Fin<input type="time" value={form.end_time} disabled={checking} onChange={set('end_time')} /></label>
        </div>
        <label>Categoría
          <select value={form.category} disabled={checking} onChange={set('category')}>{CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
        <label>Aula
          <select value={form.classroom_id} disabled={checking} onChange={set('classroom_id')}>
            <option value="">Sin asignar</option>
            {classrooms.map(c => <option key={c.id} value={c.id}>{roomText(c)}</option>)}
          </select>
        </label>
        {blocks.length > 0 && (
          <div className="alert alert--error" style={{ margin: 0 }} role="alert">
            <strong>No se cambió.</strong> {blocks.join(' ')}
          </div>
        )}
        <div className="slot-pop__actions">
          <Button type="button" size="sm" variant="danger" disabled={checking} onClick={onRemove}>Quitar bloque</Button>
          <Button type="submit" size="sm" disabled={checking || isSame}>{checking ? 'Revisando…' : 'Cambiar'}</Button>
        </div>
      </form>
      <button type="button" className="slot-pop__close" aria-label="Cerrar" onClick={onClose}>×</button>
    </div>
  )
}
