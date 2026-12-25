/* Verano: SICHA no nombra secciones (la letra la pone la facultad con el horario oficial).
   Si un curso tiene dos grupos, se distinguen por su docente; si es el mismo, por «Grupo 1» y «Grupo 2». */
export function groupLabels(teacherNames) {
  if (teacherNames.length < 2) return teacherNames.map(() => null)
  const distinct = teacherNames.every(Boolean) && new Set(teacherNames).size === teacherNames.length
  return teacherNames.map((name, i) => (distinct ? name : `Grupo ${i + 1}`))
}
