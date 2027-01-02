import { useEffect } from 'react'
import { BOT, useTelegramLink } from '../../../hooks/useTelegramLink'

const STATES = {
  conectado: { ok: true, title: 'Telegram conectado', text: 'Te llegan los avisos que son solo para ti, como si falta tu formulario.' },
  silenciado: { title: 'Avisos silenciados', text: 'Escribiste /silenciar en el bot. Envíale /activar para volver a recibirlos.' },
  bloqueado: { title: 'El bot está bloqueado', text: 'Desbloquéalo en Telegram y conéctate otra vez.' },
  no: { title: 'Todavía no estás conectado', text: 'Conéctalo una sola vez para recibir los avisos que son solo para ti. No pide contraseña ni tu número.' }
}

export default function TelegramLink() {
  const { status, link, busy, error, load, connect, disconnect } = useTelegramLink()
  useEffect(() => { load() }, [load])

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
          <button type="button" className="negrita__unlink" disabled={busy} onClick={disconnect}>Desconectar</button>
        )}
      </div>
    </div>
  )
}
