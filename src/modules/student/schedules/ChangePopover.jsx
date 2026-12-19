import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getSectionChangeGroups, submitChangeRequest } from '../../../services/regular.service'
import { DAY_NAMES } from '../../../shared/schedule/days'
import Button from '../../../components/Button'
import { prettyCourseName } from '../../../shared/courseName'

const hhmm = t => String(t ?? '').slice(0, 5)
const DAYS = DAY_NAMES.slice(0, 6)

/* Tarjetita tipo Google Calendar para pedir un cambio sobre un bloque */
export default function ChangePopover({ block, anchor, canRequest, onClose, onRemove }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ top: anchor.y, left: anchor.x })
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ day: block.day, start: hhmm(block.start), end: hhmm(block.end), reason: '' })
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)

  async function load() {
    try { setGroups(await getSectionChangeGroups(block.sectionId)) }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [block.sectionId])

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
  }, [anchor.x, anchor.y, loading, done])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function send({ day, start, end, reason }) {
    setError(null)
    if (!reason.trim()) return setError('Cuéntanos por qué necesitas el cambio')
    if (start >= end) return setError('La hora de fin debe ser mayor que la de inicio')
    setSending(true)
    try {
      const r = await submitChangeRequest({ sectionId: block.sectionId, type: 'mover_horario', reason, day, start, end })
      setDone(r)
      await load()
    } catch (e) { setError(e.message) }
    finally { setSending(false) }
  }

  const others = groups.filter(g => g.request_type === 'mover_horario' && g.proposed_day)

  return (
    <div ref={ref} className="chg-pop" style={{ top: pos.top, left: pos.left }} role="dialog"
      aria-label={`Pedir cambio de ${block.courseCode}`}>
      <button type="button" className="chg-pop__x" onClick={onClose} aria-label="Cerrar">×</button>
      <div className="chg-pop__title">
        <span className="chg-pop__dot" style={{ background: block.color }} />
        <div>
          <div className="chg-pop__name">{prettyCourseName(block.courseName) || block.courseCode}</div>
          <div className="chg-pop__muted">{block.courseCode} · Sección {block.sectionCode}</div>
        </div>
      </div>
      {onRemove && (
        <div>
          <Button size="sm" variant="ghost" onClick={() => { onRemove(block.sectionId); onClose() }}>
            Quitar de mi horario
          </Button>
        </div>
      )}
      <div className="chg-pop__now">
        Ahora: <strong>{block.day} {hhmm(block.start)}–{hhmm(block.end)}</strong>
        {' '}({block.category}{block.classroom ? ` · ${block.classroom}` : ''})
      </div>

      {loading ? <div className="chg-pop__muted">Cargando pedidos…</div> : others.length > 0 && (
        <div className="chg-pop__groups">
          <div className="chg-pop__label">Lo que ya piden tus compañeros</div>
          {others.map((g, i) => {
            const d = DAY_NAMES[g.proposed_day - 1]
            return (
              <div key={i} className="chg-pop__group">
                <div>
                  <strong>{d} {hhmm(g.proposed_start)}–{hhmm(g.proposed_end)}</strong>
                  <div className="chg-pop__muted">
                    {g.supporters} {g.supporters === 1 ? 'compañero lo pide' : 'compañeros lo piden'}
                    {g.mine && ` · tú ya te sumaste${g.my_status && g.my_status !== 'pendiente' ? ` (${g.my_status})` : ''}`}
                  </div>
                </div>
                {!g.mine && canRequest && (
                  <Button size="sm" variant="ghost" disabled={sending}
                    onClick={() => send({ day: d, start: hhmm(g.proposed_start), end: hhmm(g.proposed_end),
                      reason: form.reason.trim() || 'Me sumo a este pedido' })}>
                    Sumarme
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {!canRequest ? (
        <div className="chg-pop__muted" style={{ marginTop: 8 }}>En esta etapa no se reciben pedidos de cambio.</div>
      ) : done ? (
        <div className="alert alert--success" style={{ marginTop: 8 }}>
          Pedido enviado. {done.supporters > 1
            ? `Ya son ${done.supporters} compañeros pidiendo lo mismo.`
            : 'Eres el primero en pedirlo.'}
          {(done.conflicts ?? []).length > 0 && ' Ojo: a esa hora el aula o el docente ya tienen otra clase; el docente lo tendrá en cuenta.'}
          <div style={{ marginTop: 6 }}>
            <Link to="/regular/solicitudes">Ver mis pedidos</Link>
          </div>
        </div>
      ) : (
        <div className="chg-pop__form">
          <div className="chg-pop__label">Pedir otro horario</div>
          <div className="chg-pop__row">
            <select className="form-select" value={form.day} onChange={e => set('day', e.target.value)} aria-label="Nuevo día">
              {DAYS.map(d => <option key={d}>{d}</option>)}
            </select>
            <input className="form-input" type="time" value={form.start} onChange={e => set('start', e.target.value)} aria-label="Desde" />
            <input className="form-input" type="time" value={form.end} onChange={e => set('end', e.target.value)} aria-label="Hasta" />
          </div>
          <textarea className="form-input" rows={2} placeholder="¿Por qué lo necesitas?"
            value={form.reason} onChange={e => set('reason', e.target.value)} />
          <div className="chg-pop__actions">
            <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button size="sm" variant="primary" disabled={sending} onClick={() => send(form)}>
              {sending ? 'Enviando…' : 'Enviar pedido'}
            </Button>
          </div>
        </div>
      )}
      {error && <div className="alert alert--error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  )
}
