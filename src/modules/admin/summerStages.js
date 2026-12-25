/* Etapas del verano, en orden. El nombre es el mismo en todo el panel.
   `next`: el botón del siguiente paso; `ask`: lo que se confirma antes de darlo. */
export const SUMMER_STAGES = [
  { state: 'configuracion', name: 'En configuración',
    help: 'Los alumnos todavía no ven nada. Revisa la fecha de cierre y abre el sondeo 1.',
    next: 'Abrir el sondeo 1', ask: 'Se avisará a todos los alumnos que ya pueden elegir sus cursos.' },
  { state: 'sondeo_abierto', name: 'Sondeo 1 abierto',
    help: 'Los alumnos están eligiendo cursos. Mira los votos en «Verano: demanda».',
    next: 'Cerrar el sondeo 1', ask: 'Los alumnos ya no podrán elegir ni cambiar cursos hasta el sondeo 2. Se les avisará.' },
  { state: 'sondeo_cerrado', name: 'Sondeo 1 cerrado',
    help: 'Mira qué cursos pidieron en «Verano: demanda» antes de buscar docentes.',
    next: 'Pasar a evaluar los cursos', ask: 'Los docentes que propongas ya podrán armar y compartir su horario.' },
  { state: 'cursos_en_evaluacion', name: 'Cursos en evaluación',
    help: 'Abre los cursos y propón docentes en «Verano: demanda». Si un docente todavía no te confirma, puedes hacerlo durante el sondeo 2.',
    next: 'Abrir el sondeo 2', ask: 'Se avisará a todos los alumnos que ya pueden decidir de nuevo.' },
  { state: 'confirmacion_final', name: 'Sondeo 2 abierto',
    help: 'Los alumnos deciden de nuevo. Mientras tanto puedes abrir o descartar cursos, proponer docentes y poner el precio en «Verano: demanda».',
    next: 'Cerrar el sondeo 2', ask: 'Los alumnos ya no podrán cambiar su decisión. Se les avisará.' },
  { state: 'sondeo_2_cerrado', name: 'Sondeo 2 cerrado',
    help: 'Falta decidir qué cursos se abren. Los docentes que faltan todavía pueden compartir su horario.',
    next: 'Aplicar la decisión final de cursos', ask: 'Se avisará a los alumnos y a los docentes qué cursos se abren. No se deshace.' },
  { state: 'cursos_confirmados', name: 'Decisión final aplicada',
    help: 'Los alumnos de un curso que no se abre pueden cambiar hasta que venza el plazo, y los docentes envían su horario final. Si ves un error en un horario, devuélveselo al docente antes de publicar.',
    next: 'Publicar el horario guía' },
  { state: 'horario_publicado', name: 'Horario guía publicado',
    help: 'Los alumnos ya ven el horario guía y es definitivo: si algo cambia, avísales por WhatsApp. La matrícula oficial la abre la UNI en su propia página.',
    next: 'Cerrar el ciclo de verano', ask: 'Los alumnos conservan su horario guía. No se puede deshacer.' },
  { state: 'cerrado', name: 'Ciclo de verano cerrado', help: 'No queda ningún paso pendiente.' }
]

// Publicado el horario guía, el verano es definitivo: si algo cambia, se avisa por WhatsApp
export const isSummerFinal = state => ['horario_publicado', 'cerrado'].includes(state)

export const stageIndex = state => SUMMER_STAGES.findIndex(s => s.state === state)
export const summerStageName = state => SUMMER_STAGES[stageIndex(state)]?.name ?? state
