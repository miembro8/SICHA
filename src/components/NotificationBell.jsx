import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { getMyNotifications, markNotificationsRead } from '../services/notifications.service'
import CourseName from './CourseName'
import Icon from './Icon'
import './NotificationBell.css'

/* Se consulta cada 3 minutos con la pestaña visible (y al abrirla), en vez de abrir una conexión en
 * tiempo real por persona: el plan gratis no lo soporta con cientos de alumnos. */
const REFRESH_MS = 180_000

const ROLE_NAME = { student: 'Estudiante', secretary: 'Secretaría', admin: 'Administrador' }
const COURSE = /\b([A-Z]{2,4}\d{2,3}) ([A-ZÁÉÍÓÚÜÑ]+(?: [A-ZÁÉÍÓÚÜÑ]+)*(?: · [A-ZÁÉÍÓÚÜÑ]+)?)(?![\wáéíóúüñ])/g

/* Los avisos guardan el curso como «BMA02 CALCULO INTEGRAL»: se destaca el nombre y el código va pequeño. */
function NoticeText({ text }) {
  const clean = text.replace(/(tienes el rol: )(\w+)/, (_, a, r) => a + (ROLE_NAME[r] ?? r))
  const parts = []
  let last = 0
  for (const m of clean.matchAll(COURSE)) {
    parts.push(clean.slice(last, m.index),
      <span key={m.index}><strong><CourseName name={m[2]} /></strong> <small>{m[1]}</small></span>)
    last = m.index + m[0].length
  }
  return <>{parts}{clean.slice(last)}</>
}

function timeAgo(iso) {
  const min = Math.floor((Date.now() - new Date(iso)) / 60_000)
  if (min < 1) return 'Ahora'
  if (min < 60) return `Hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `Hace ${h} h`
  return new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', timeZone: 'America/Lima' })
}

export default function NotificationBell() {
  const { profile } = useAuth()
  const userId = profile?.id
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const btnRef = useRef(null)
  const requestRef = useRef(0)   // descarta respuestas atrasadas
  const lastRef = useRef(0)      // última consulta: cambiar de página o de pestaña no repite una reciente

  const load = useCallback(async () => {
    if (!userId) return
    const n = ++requestRef.current
    lastRef.current = Date.now()
    try {
      const next = await getMyNotifications(userId)
      if (n === requestRef.current) { setData(next); setError(false) }
    } catch {
      if (n === requestRef.current) setError(true)
    }
  }, [userId])

  useEffect(() => { load() }, [load])
  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible' && Date.now() - lastRef.current >= REFRESH_MS - 1_000) load() }
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      requestRef.current++
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  useEffect(() => {
    if (!open) return
    const onDown = e => { if (!rootRef.current?.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus() } }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function markRead(id) {
    requestRef.current++
    const now = new Date().toISOString()
    setData(d => d && ({
      unread: id ? Math.max(0, d.unread - 1) : 0,
      items: d.items.map(i => (!i.read_at && (!id || i.id === id) ? { ...i, read_at: now } : i))
    }))
    try { await markNotificationsRead(userId, id) } catch { /* al recargar vuelve el estado real */ }
    load()
  }

  function openItem(item) {
    if (!item.read_at) markRead(item.id)
    setOpen(false)
    if (item.link?.startsWith('/')) navigate(item.link)
  }

  const unread = data?.unread ?? 0
  const label = unread ? `Avisos: ${unread} sin leer` : 'Avisos'

  return (
    <div className="bell" ref={rootRef}>
      <button ref={btnRef} type="button" className="bell__btn" title={label} aria-label={label}
        aria-expanded={open} onClick={() => { if (!open) load(); setOpen(!open) }}>
        <Icon name="bell" />
        {unread > 0 && <span className="bell__count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && (
        <section className="bell__panel" aria-label="Avisos">
          <header className="bell__head">
            <h2>Avisos</h2>
            {unread > 0 && (
              <button type="button" className="bell__all" onClick={() => markRead()}>Marcar todos como leídos</button>
            )}
          </header>
          {data?.items.length ? (
            <ul className="bell__list">
              {data.items.map(i => (
                <li key={i.id}>
                  <button type="button" className={`bell__item ${i.read_at ? '' : 'is-unread'}`} onClick={() => openItem(i)}>
                    <span className="bell__title">
                      <NoticeText text={i.title} />
                      {!i.read_at && <span className="bell__sr"> (sin leer)</span>}
                    </span>
                    {i.body && <span className="bell__body"><NoticeText text={i.body} /></span>}
                    <time className="bell__time" dateTime={i.created_at}>{timeAgo(i.created_at)}</time>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bell__empty">
              {error ? 'No se pudieron cargar tus avisos. Inténtalo de nuevo en un momento.'
                : data ? 'No tienes avisos por ahora.' : 'Cargando tus avisos…'}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
