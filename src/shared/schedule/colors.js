// Paleta viva tipo joya para bloques de cursos (texto blanco legible).
export const PALETTE = [
  '#3446A8', '#7C3AED', '#0F766E', '#B7791F', '#BE185D',
  '#0369A1', '#4D7C0F', '#9333EA', '#C2410C', '#155E75'
]

export function getCourseColor(seed) {
  if (!seed) return PALETTE[0]
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}
