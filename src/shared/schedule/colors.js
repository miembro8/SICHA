// Acentos tipo Gemini/Telegram y grises para bloques de cursos (texto blanco legible).
export const PALETTE = [
  '#1A73E8', '#7B4FB8', '#C2456A', '#1A8BC4', '#262626',
  '#5B5BD6', '#B0558F', '#0F7A8A', '#404040', '#8E5AD0'
]

export function getCourseColor(seed) {
  if (!seed) return PALETTE[0]
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}
