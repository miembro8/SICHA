// datetime-local <-> ISO
export const toLocal = iso => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
export const fromLocal = v => (v ? new Date(v).toISOString() : null)

// Fecha y hora cortas, en 24 horas: «p. m.» deja un punto de más al final de la frase
export const shortDate = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })
