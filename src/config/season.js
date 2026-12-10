// Temporada navideña: se activa sola del 1 de diciembre al 6 de enero.
// Para forzarla, define VITE_NAVIDAD=on u off en Cloudflare Pages.
function isChristmasSeason(d = new Date()) {
  const m = d.getMonth(), day = d.getDate()
  return (m === 11) || (m === 0 && day <= 6)
}

const flag = import.meta.env.VITE_NAVIDAD
export const CHRISTMAS = flag === 'on' ? true : flag === 'off' ? false : isChristmasSeason()

export const NEGRITA_IMG    = CHRISTMAS ? '/negrita-navidad.png' : '/negrita.png'
export const NEGRITA_AVATAR = CHRISTMAS ? '/negrita-navidad-avatar.png' : '/negrita-avatar.png'
