/* Montos en soles, como en la tabla de precios de la facultad */
export const soles = n => `S/ ${Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
