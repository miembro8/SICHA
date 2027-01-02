import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { NEGRITA_ASSISTANTS } from '../modules/student/negrita/negrita.config'
import { SEASON, NEGRITA_AVATAR } from '../config/season'
import { BOT, useTelegramLink } from '../hooks/useTelegramLink'
import './NegritaFab.css'

const TELEGRAM = {
  conectado: 'Telegram conectado',
  silenciado: 'Avisos silenciados',
  bloqueado: 'Bot bloqueado en Telegram',
  no: 'Telegram sin conectar'
}

/* Botón flotante con Negrita: abre los asistentes desde cualquier página. */
export default function NegritaFab() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const ref = useRef(null)
  const { status, link, busy, error, load, connect } = useTelegramLink()
  const linked = status === 'conectado' || status === 'silenciado'

  useEffect(() => { setOpen(false) }, [pathname])
  useEffect(() => { if (open) load() }, [open, load])     // solo se consulta al abrir el panel
  useEffect(() => {
    if (!open) return
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  if (pathname.startsWith('/negrita')) return null

  return (
    <div className="nfab" ref={ref}>
      {open && (
        <div className="nfab__panel" role="dialog" aria-label="Negrita, asistente virtual">
          <div className="nfab__head">
            <img src={NEGRITA_AVATAR} alt="" />
            <div>
              <strong>{SEASON?.hello ?? 'Hola, soy Negrita'}</strong>
              <span>¿Sobre qué tema es tu duda?</span>
            </div>
          </div>
          <div className="nfab__list">
            {NEGRITA_ASSISTANTS.map(a => (
              <a key={a.key} href={a.url} target="_blank" rel="noreferrer noopener" className="nfab__item">
                <span>{a.title}</span><span aria-hidden="true">↗</span>
              </a>
            ))}
          </div>
          {status && (
            <div className="nfab__tg">
              <div className="nfab__tg-row">
                <span className="nfab__state" role="status">
                  <span className={`nfab__mark ${status === 'conectado' ? 'is-ok' : 'is-no'}`} aria-hidden="true">{status === 'conectado' ? '✓' : '✗'}</span>
                  {TELEGRAM[status]}
                </span>
                {linked
                  ? <a className="nfab__tg-btn" href={BOT} target="_blank" rel="noreferrer noopener">Abrir ↗</a>
                  : <button type="button" className="nfab__tg-btn" disabled={busy} onClick={connect}>{link ? 'Reintentar' : 'Conectar'}</button>}
              </div>
              {link && !linked && <p>En Telegram pulsa <strong>Iniciar</strong> y vuelve aquí. <a href={link} target="_blank" rel="noreferrer noopener">¿No se abrió?</a></p>}
              {status === 'silenciado' && <p>Envía /activar al bot para volver a recibirlos.</p>}
              {status === 'bloqueado' && !link && <p>Desbloquéalo en Telegram y conéctate otra vez.</p>}
            </div>
          )}
          {error && <p className="nfab__error" role="alert">{error}</p>}
          <div className="nfab__foot">
            <Link to="/negrita" className="nfab__more">Ver todo</Link>
          </div>
        </div>
      )}
      <button type="button" className={`nfab__btn ${open ? 'is-open' : ''}`} onClick={() => setOpen(o => !o)}
        aria-expanded={open} aria-label={open ? 'Cerrar Negrita' : 'Preguntar a Negrita'}>
        <img src={NEGRITA_AVATAR} alt="" />
        <span className="nfab__label">Pregúntale a Negrita</span>
      </button>
    </div>
  )
}
