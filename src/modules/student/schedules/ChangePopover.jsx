import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getSectionChangeGroups, submitChangeRequest, getSameCycleClashes, isSectionFinal } from '../../../services/regular.service'
import { DAY_NAMES } from '../../../shared/schedule/days'
import Button from '../../../components/Button'
import { prettyCourseName } from '../../../shared/courseName'

const hhmm = t => String(t ?? '').slice(0, 5)
const DAYS = DAY_NAMES.slice(0, 6)

const STATUS = { pendiente: 'pendiente', en_revision: 'en revisión', en_conflicto: 'en revisión',
                 aprobada: 'aceptado', rechazada: 'no aceptado',
                 reemplazada: 'reemplazado por otro horario', sin_respuesta: 'no se aplicó' }

// «3 compañeros lo piden», «Lo pediste tú · aceptado», «Tú y 2 compañeros más · pendiente»
function groupLine(g) {
  const pendingMine = g.mine && ['pendiente', 'en_revision', 'en_conflicto'].includes(g.my_status)
  const others = Math.max(0, (g.supporters ?? 0) - (pendingMine ? 1 : 0))
  if (!g.mine) return `${others} ${others === 1 ? 'compañero lo pide' : 'compañeros lo piden'}`
  const st = STATUS[g.my_status] ?? g.my_status
  if (others === 0) return `Lo pediste tú · ${st}`
  return `Tú y ${others} ${others === 1 ? 'compañero más' : 'compañeros más'} · ${st}`
}

/* Tarjetita tipo Google Calendar para pedir un cambio sobre un bloque */
export default function ChangePopover({ block, anchor, canRequest: stageOpen, onClose, onRemove }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ top: anchor.y, left: anchor.x })
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ day: block.day, start: hhmm(block.start), end: hhmm(block.end), reason: '' })
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const [clashes, setClashes] = useState([])
  const [final, setFinal] = useState(false)
  const canRequest = stageOpen && !final

  async function load() {
    try { setGroups(await getSectionChangeGroups(block.sectionId)) }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [block.sectionId])
  useEffect(() => {
    let alive = true
    if (stageOpen) isSectionFinal(block.sectionId).then(f => alive && setFinal(f))
    return () => { alive = false }
  }, [block.sectionId, stageOpen])

  // ¿El nuevo horario chocaría con otro curso del mismo ciclo y sección?
  useEffect(() => {
    if (!canRequest || !form.start || !form.end || form.start >= form.end) { setClashes([]); return }
    let alive = true
    const t = setTimeout(async () => {
      try {
        const c = await getSameCycleClashes({ sectionId: block.sectionId, slotId: block.slotId,
          day: form.day, start: form.start, end: form.end })
        if (alive) setClashes(c)
      } catch { if (alive) setClashes([]) }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [form.day, form.start, form.end, block.sectionId, block.slotId, canRequest])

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
  // La clase mantiene su duración: al cambiar la hora de inicio, el fin se mueve solo
  const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m }
  const toHHMM = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
  const duration = toMin(hhmm(block.end)) - toMin(hhmm(block.start))
  const setStart = v => setForm(f => ({ ...f, start: v, end: v ? toHHMM(Math.min(toMin(v) + duration, 23 * 60 + 59)) : f.end }))
  const unchanged = form.day === block.day && form.start === hhmm(block.start) && form.end === hhmm(block.end)

  async function send({ day, start, end, reason }) {
    setError(null)
    if (!reason.trim()) return setError('Cuéntanos por qué necesitas el cambio')
    if (start >= end) return setError('La hora de fin debe ser mayor que la de inicio')
    if (day === block.day && start === hhmm(block.start) && end === hhmm(block.end)) {
      return setError('Ese es el horario actual. Elige otro día u hora.')
    }
    if (day === form.day && start === form.start && end === form.end && clashes.length > 0) {
      return setError('Ese horario choca con otro curso de tu ciclo; el docente no podría aceptarlo.')
    }
    setSending(true)
    try {
      const r = await submitChangeRequest({ sectionId: block.sectionId, slotId: block.slotId, type: 'mover_horario', reason, day, start, end })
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
                  <div className="chg-pop__muted">{groupLine(g)}</div>
                  {g.mine && g.my_status === 'aprobada' && (
                    <div className="chg-pop__muted">
                      {d === block.day && hhmm(g.proposed_start) === hhmm(block.start) && hhmm(g.proposed_end) === hhmm(block.end)
                        ? 'Ya está en tu horario.'
                        : 'Se verá aquí cuando el docente envíe su horario final.'}
                    </div>
                  )}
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
        <div className="chg-pop__muted" style={{ marginTop: 8 }}>
          {final
            ? 'El docente ya envió el horario final de este curso, así que ya no se reciben pedidos.'
            : 'En esta etapa no se reciben pedidos de cambio.'}
        </div>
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
            <input className="form-input" type="time" value={form.start} onChange={e => setStart(e.target.value)} aria-label="Desde" />
            <input className="form-input" type="time" value={form.end} readOnly aria-label="Hasta"
              title="La clase mantiene su duración" />
          </div>
          <div className="chg-pop__muted">La clase dura {duration % 60 ? `${(duration / 60).toFixed(1)} h` : `${duration / 60} h`}; el fin se ajusta solo.</div>
          {unchanged && (
            <div className="chg-pop__muted">Cambia el día o las horas para pedir otro horario.</div>
          )}
          {clashes.length > 0 && (
            <div className="alert alert--warning chg-pop__warn">
              Ese horario choca con {clashes.map(c => `${prettyCourseName(c.course_name) || c.course_code} · ${c.section_code} (${DAY_NAMES[c.day_of_week - 1]} ${hhmm(c.start_time)}–${hhmm(c.end_time)})`).join(', ')},
              {' '}de tu mismo ciclo. El docente no podría aceptarlo: elige otra hora.
            </div>
          )}
          <textarea className="form-input" rows={2} placeholder="¿Por qué lo necesitas?"
            value={form.reason} onChange={e => set('reason', e.target.value)} />
          <div className="chg-pop__actions">
            <Button size="sm" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button size="sm" variant="primary" disabled={sending || unchanged || clashes.length > 0} onClick={() => send(form)}>
              {sending ? 'Enviando…' : 'Enviar pedido'}
            </Button>
          </div>
        </div>
      )}
      {error && <div className="alert alert--error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  )
}
