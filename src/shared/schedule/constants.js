export const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const HOUR_START = 6
export const HOUR_END = 23
export const HOURS = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i)
export const ROW_HEIGHT = 60  // px por hora

export const RULES = {
  TT_ONLY_MAX: 4,
  TP_ONLY_MAX: 2,
  COMBINED_TT_MAX: 2,
  COMBINED_TP_MAX: 2,
  GLOBAL_MAX: 4
}
