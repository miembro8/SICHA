/* Con muchos alumnos a la vez, el servidor puede tardar minutos o devolver una página de error.
   Aquí cada pedido a la base tiene un tiempo máximo y el fallo llega con un mensaje que se entiende.
   Repetir un guardado no duplica nada: la base reemplaza lo anterior. */
export const BUSY_MESSAGE =
  'SICHA está recibiendo muchas visitas y no respondió a tiempo. Espera un minuto y vuelve a intentarlo.'

const TIMEOUT_MS = 25_000
const BUSY_STATUS = [502, 503, 504, 520, 521, 522, 523, 524]

const busy = () => new Response(JSON.stringify({ message: BUSY_MESSAGE, code: 'SICHA_BUSY' }), {
  status: 504, headers: { 'Content-Type': 'application/json' }
})

export async function busyFetch(input, init = {}) {
  // La sesión (auth) y Realtime manejan sus propios reintentos
  if (!String(input?.url ?? input).includes('/rest/v1/')) return fetch(input, init)

  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  const cancel = () => abort.abort()
  init.signal?.addEventListener('abort', cancel)
  try {
    const res = await fetch(input, { ...init, signal: abort.signal })
    if (BUSY_STATUS.includes(res.status)) return busy()
    // La base cortó la consulta por demorar demasiado
    if (res.status === 500 && (await res.clone().json().catch(() => null))?.code === '57014') return busy()
    return res
  } catch (e) {
    if (abort.signal.aborted && !init.signal?.aborted) return busy()
    throw e
  } finally {
    clearTimeout(timer)
    init.signal?.removeEventListener('abort', cancel)
  }
}
