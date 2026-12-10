import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { NEGRITA_ASSISTANTS } from '../modules/student/negrita/negrita.config'
import { CHRISTMAS, NEGRITA_AVATAR } from '../config/season'
import './NegritaFab.css'

/* Botón flotante con Negrita: abre los asistentes desde cualquier página. */
export default function NegritaFab() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const ref = useRef(null)

  useEffect(() => { setOpen(false) }, [pathname])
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
              <strong>{CHRISTMAS ? '¡Felices fiestas!' : 'Hola, soy Negrita'}</strong>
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
          <div className="nfab__foot">
            <a className="nfab__tg" href="https://t.me/SichaNegritaBot" target="_blank" rel="noreferrer noopener">Abrir en Telegram ↗</a>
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
