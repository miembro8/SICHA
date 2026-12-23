// "CALCULO AVANZADO PARA INGENIERIA II" → "Calculo Avanzado para Ingenieria II"
const SMALL = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'en', 'para', 'por', 'a', 'al', 'con'])
const ROMAN = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i

export function prettyCourseName(name) {
  if (!name) return ''
  return String(name).toLowerCase().split(/\s+/).map((w, i) => {
    if (ROMAN.test(w)) return w.toUpperCase()
    if (i > 0 && SMALL.has(w)) return w
    return w.charAt(0).toUpperCase() + w.slice(1)
  }).join(' ')
}
