// Paleta en escala de grises para bloques de cursos (texto blanco legible).
export const PALETTE = [
  '#262626', '#404040', '#525252', '#3A3A3A', '#5C5C5C',
  '#333333', '#4A4A4A', '#2E2E2E', '#575757', '#454545'
]

export function getCourseColor(seed) {
  if (!seed) return PALETTE[0]
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}
