import { useEffect, useState } from 'react'
import { getTelegramCode, getTelegramStatus, unlinkTelegram } from '../../../services/telegram.service'

const BOT = 'https://t.me/SichaNegritaBot'

const STATES = {
  conectado: { ok: true, title: 'Telegram conectado', text: 'Te llegan los avisos que son solo para ti, como si falta tu formulario.' },
  silenciado: { title: 'Avisos silenciados', text: 'Escribiste /silenciar en el bot. Envíale /activar para volver a recibirlos.' },
  bloqueado: { title: 'El bot está bloqueado', text: 'Desbloquéalo en Telegram y conéctate otra vez.' },
  no: { title: 'Todavía no estás conectado', text: 'Conéctalo una sola vez para recibir los avisos que son solo para ti. No pide contraseña ni tu número.' }
}

/* El código del enlace vuelve por el bot cuando el alumno pulsa «Iniciar»: mientras tanto se consulta si ya llegó */
export default function TelegramLink() {
  const [status, setStatus] = useState(null)
  const [link, setLink] = useState(null)          // enlace abierto, esperando «Iniciar»
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => { getTelegramStatus().then(setStatus, e => setError(e.message)) }, [])
  useEffect(() => {
    if (!link) return
    let tries = 0
    const check = () => getTelegramStatus().then(s => { setStatus(s); if (s === 'conectado') setLink(null) }, () => {})
    const t = setInterval(() => { if (++tries > 45) clearInterval(t); else if (!document.hidden) check() }, 4000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check) }
  }, [link])

  async function run(action) {
    setBusy(true); setError(null)
    try { await action() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  function connect() {
    const tab = window.open('', '_blank')         // se abre con el clic; después de esperar, el navegador lo bloquearía
    if (tab) tab.opener = null
    run(async () => {
      try {
        const url = `${BOT}?start=c_${await getTelegramCode()}`
        if (tab) tab.location.href = url
        setLink(url)
      } catch (e) { tab?.close(); throw e }
    })
  }

  const state = STATES[status]
  return (
    <div className="negrita__link">
      {state && (
        <div className={`negrita__status ${state.ok ? 'is-ok' : 'is-no'}`} role="status">
          <span className="negrita__mark" aria-hidden="true">{state.ok ? '✓' : '✗'}</span>
          <div><strong>{state.title}</strong><div>{state.text}</div></div>
        </div>
      )}
      {link && status !== 'conectado' && (
        <p className="negrita__wait">En Telegram pulsa <strong>Iniciar</strong> y vuelve aquí: la ✗ cambiará a ✓. <a href={link} target="_blank" rel="noreferrer noopener">¿No se abrió? Abrir Telegram</a></p>
      )}
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      <div className="negrita__link-actions">
        {status && !state.ok && status !== 'silenciado' && (
          <button type="button" className="negrita__tg-btn" disabled={busy} onClick={connect}>{link ? 'Intentar otra vez' : 'Conectar mi Telegram'}</button>
        )}
        {(state?.ok || status === 'silenciado') && <a className="negrita__tg-btn" href={BOT} target="_blank" rel="noreferrer noopener">Abrir @SichaNegritaBot</a>}
        {status && status !== 'no' && (
          <button type="button" className="negrita__unlink" disabled={busy} onClick={() => run(async () => { await unlinkTelegram(); setLink(null); setStatus(await getTelegramStatus()) })}>Desconectar</button>
        )}
      </div>
    </div>
  )
}
