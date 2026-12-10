// Paleta sobria para bloques de cursos (texto blanco legible en ambos modos).
export const PALETTE = [
  '#334155', '#2563EB', '#0F766E', '#7C3AED', '#B45309',
  '#0E7490', '#4D7C0F', '#BE185D', '#4338CA', '#9A3412'
]

export function getCourseColor(seed) {
  if (!seed) return PALETTE[0]
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}
