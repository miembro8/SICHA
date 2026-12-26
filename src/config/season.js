// Decoración de temporada. Se activa sola según la fecha:
//   Navidad: del 1 al 25 de diciembre · Año Nuevo: del 26 de diciembre al 6 de enero.
// Para forzarla, define VITE_TEMPORADA=navidad, anio-nuevo u off en Cloudflare Pages.
function seasonByDate(d) {
  const m = d.getMonth(), day = d.getDate()
  if (m === 11) return day <= 25 ? 'navidad' : 'anio-nuevo'
  if (m === 0 && day <= 6) return 'anio-nuevo'
  return null
}

const now = new Date()
// El año que se celebra: en diciembre, el que viene; en enero, el actual.
const newYear = now.getMonth() === 0 ? now.getFullYear() : now.getFullYear() + 1

const SEASONS = {
  navidad: {
    key: 'navidad',
    chip: '🎄 Felices fiestas',
    hello: '¡Felices fiestas!',
    dashboard: '🎄 ¡Felices fiestas! Negrita te acompaña esta temporada.',
    login: '🎄 Felices fiestas de parte de Negrita y el equipo SICHA',
    img: '/negrita-navidad.png',
    avatar: '/negrita-navidad-avatar.png',
    imgAlt: 'Negrita con gorro navideño'
  },
  'anio-nuevo': {
    key: 'anio-nuevo',
    chip: `🎉 Feliz ${newYear}`,
    hello: `¡Feliz ${newYear}!`,
    dashboard: `🎉 ¡Feliz Año Nuevo ${newYear}! Negrita te acompaña en este nuevo comienzo.`,
    login: `🎉 Feliz Año Nuevo ${newYear} de parte de Negrita y el equipo SICHA`,
    img: '/negrita-anio-nuevo.png',
    avatar: '/negrita-anio-nuevo-avatar.png',
    imgAlt: 'Negrita con gorro de fiesta de Año Nuevo'
  }
}

const flag = import.meta.env.VITE_TEMPORADA
export const SEASON = SEASONS[flag === 'off' ? null : flag || seasonByDate(now)] ?? null

// Clase para los paneles negros: cambia el brillo de fondo según la temporada.
export const SEASON_CLASS = SEASON ? `is-${SEASON.key}` : ''

export const NEGRITA_IMG    = SEASON?.img ?? '/negrita.png'
export const NEGRITA_AVATAR = SEASON?.avatar ?? '/negrita-avatar.png'
