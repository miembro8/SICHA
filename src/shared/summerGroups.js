/* Verano: SICHA no nombra secciones (la letra la pone la facultad con el horario oficial).
   Si un curso tiene dos grupos, se distinguen por su docente; si es el mismo, por «Grupo 1» y «Grupo 2». */
export function groupLabels(teacherNames) {
  if (teacherNames.length < 2) return teacherNames.map(() => null)
  const distinct = teacherNames.every(Boolean) && new Set(teacherNames).size === teacherNames.length
  return teacherNames.map((name, i) => (distinct ? name : `Grupo ${i + 1}`))
}

/* «Sí o sí» y «opcional» solo se marcan en el sondeo 1 */
export const inSurvey1 = state => ['configuracion', 'sondeo_abierto', 'cursos_en_evaluacion'].includes(state)

/* Cursos que salen en las gráficas. Sondeo 1: los que tienen votos. Sondeo 2: los abiertos y los que
   nadie ha abierto pero tienen votos. Después de la decisión final: solo los que se abren. */
export const chartsCourse = (r, state) => {
  if (['cursos_confirmados', 'confirmacion_pago'].includes(state)) return r.course_status === 'confirmado'
  if (['confirmacion_final', 'sondeo_2_cerrado'].includes(state)) {
    return r.course_status === 'confirmado' || (r.course_status !== 'descartado' && r.interested > 0)
  }
  return r.interested > 0 && r.course_status !== 'descartado'
}
