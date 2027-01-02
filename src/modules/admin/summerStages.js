/* Etapas del verano, en orden. El nombre es el mismo en todo el panel.
   `next`: el botón del siguiente paso; `ask`: lo que se confirma antes de darlo. */
export const SUMMER_STAGES = [
  { state: 'configuracion', name: 'En configuración',
    help: 'Los alumnos todavía no ven nada. Si quieres, pon cuándo cerrará, y abre el sondeo 1.',
    next: 'Abrir el sondeo 1', ask: 'Se avisará a todos los alumnos que ya pueden elegir sus cursos.' },
  { state: 'sondeo_abierto', name: 'Sondeo 1 abierto',
    help: 'Los alumnos están eligiendo cursos. Mira los votos en «Verano: demanda». Se cierra solo en su fecha, o antes con el botón.',
    next: 'Cerrar el sondeo 1', ask: 'Los alumnos ya no podrán elegir ni cambiar cursos hasta el sondeo 2. Se les avisará. Después toca evaluar qué cursos se abren.' },
  { state: 'cursos_en_evaluacion', name: 'Cursos en evaluación',
    help: 'El sondeo 1 ya cerró. Mira qué pidieron, abre los cursos y propón docentes en «Verano: demanda». Si un docente todavía no te confirma, puedes hacerlo durante el sondeo 2.',
    next: 'Abrir el sondeo 2', ask: 'Se avisará a todos los alumnos que ya pueden decidir de nuevo.' },
  { state: 'confirmacion_final', name: 'Sondeo 2 abierto',
    help: 'Los alumnos deciden de nuevo. Mientras tanto puedes abrir o descartar cursos, proponer docentes y poner el precio en «Verano: demanda». Las cartas y los alumnos que falten en ellas se registran ahí antes del cierre. Se cierra solo en su fecha, o antes con el botón, si los cursos que se abren ya tienen docente, horario y precio. Al cerrar, los horarios y docentes quedan fijos y empieza el plazo para cambiar de curso, si hace falta.',
    next: 'Cerrar el sondeo 2', ask: 'Los alumnos ya no podrán cambiar su decisión y los horarios y docentes quedan fijos: ya no podrás devolver un horario ni cambiar de docente. Se les avisará. Ya no se registran cartas: quien eligió un curso con carta y no figura en ella sale de ese curso.' },
  { state: 'sondeo_2_cerrado', name: 'Sondeo 2 cerrado',
    help: 'Los horarios compartidos ya quedaron fijos. Si todos los cursos elegidos se abren, pasas directo a la confirmación final. Si alguno no se abre, primero sus alumnos tienen un plazo para cambiar.',
    next: 'Abrir el plazo para cambiar', ask: 'El plazo empieza en este momento. Se avisará a los alumnos y a la secretaría qué cursos se abren. No se deshace.' },
  { state: 'cursos_confirmados', name: 'Plazo para cambiar de curso',
    help: 'Los alumnos de un curso que no se abre pasan a otro o deciden no llevar ninguno, hasta que venza el plazo. Los horarios ya son los definitivos. Después viene la confirmación final: cada alumno confirma o descarta sus cursos, y quienes siguen envían un formulario de Google.',
    next: 'Abrir la confirmación final' },
  { state: 'confirmacion_pago', name: 'Confirmación final y orden de pago',
    help: 'Todo se hace en «Verano: demanda». 1) Cada alumno confirma o descarta sus cursos, una sola vez. 2) En la fecha que pusiste se cierra sola: sale quien no respondió y se cierran los cursos bajo su mínimo sin carta. Entonces copias los correos para dar acceso al formulario de Google. 3) Revisas las respuestas y apruebas las firmas, una por una o con el Excel revisado. 4) Cierras: el precio queda fijo y armas el Excel de la orden de pago.',
    next: 'Publicar el horario guía' },
  { state: 'horario_publicado', name: 'Horario guía publicado',
    help: 'Los alumnos ya ven el horario guía y es definitivo: si algo cambia, avísales por WhatsApp. La matrícula oficial la abre la UNI en su propia página. No queda ningún paso: el verano termina cuando actives otro periodo, y desde ahí los alumnos dejan de ver este horario.' }
]

// Las cartas se registran hasta que cierra el sondeo 2
export const canEditLetter = state => ['configuracion', 'sondeo_abierto', 'cursos_en_evaluacion', 'confirmacion_final'].includes(state)
// Cerrado el sondeo 2, un curso abierto ya no cambia de docente ni de grupos
export const areTeachersFixed = state => !canEditLetter(state)
// Desde la confirmación final, los cursos, horarios y precios ya no cambian (el precio, solo al cerrarla)
export const isSummerFixed = state => ['confirmacion_pago', 'horario_publicado', 'cerrado'].includes(state)
// Publicado el horario guía, el verano es definitivo: si algo cambia, se avisa por WhatsApp
export const isSummerFinal = state => ['horario_publicado', 'cerrado'].includes(state)

// Ya no son etapas, pero siguen en el historial. Un verano antiguo «cerrado» se ve como publicado
const OLD_NAMES = { sondeo_cerrado: 'Sondeo 1 cerrado', cerrado: 'Ciclo de verano cerrado' }

export const stageIndex = state => SUMMER_STAGES.findIndex(s => s.state === (state === 'cerrado' ? 'horario_publicado' : state))
export const summerStageName = state => OLD_NAMES[state] ?? SUMMER_STAGES[stageIndex(state)]?.name ?? state
