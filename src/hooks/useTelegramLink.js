import { useCallback, useEffect, useState } from 'react'
import { getTelegramCode, getTelegramStatus, unlinkTelegram } from '../services/telegram.service'

export const BOT = 'https://t.me/SichaNegritaBot'

/* Estado de mi Telegram y cómo conectarlo. Lo usan la página de Negrita y su botón flotante.
   El código del enlace vuelve por el bot cuando el alumno pulsa «Iniciar»: mientras tanto se consulta si ya llegó. */
export function useTelegramLink() {
  const [status, setStatus] = useState(null)      // conectado | silenciado | bloqueado | no
  const [link, setLink] = useState(null)          // enlace abierto, esperando «Iniciar»
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(() => getTelegramStatus().then(s => { setStatus(s); setError(null) }, e => setError(e.message)), [])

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
  const disconnect = () => run(async () => { await unlinkTelegram(); setLink(null); setStatus(await getTelegramStatus()) })

  return { status, link, busy, error, load, connect, disconnect }
}
