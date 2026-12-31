/* «Escuela Profesional de Ingeniería Estadística» → «Ingeniería Estadística» */
export const schoolName = name => String(name ?? '').replace(/^Escuela Profesional de /, '')
