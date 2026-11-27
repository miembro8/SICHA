export const PALETTE = [
  '#6B1F1F', '#B23A48', '#C97B4E', '#4E8B7A', '#2F6B8E',
  '#5A4E8C', '#8C4E82', '#6E7B2F', '#A8763E', '#3E7A8C'
]

export function getCourseColor(seed) {
  if (!seed) return PALETTE[0]
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  }
  return PALETTE[Math.abs(hash) % PALETTE.length]
}
