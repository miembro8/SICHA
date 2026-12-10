// Preguntas frecuentes de Negrita, escritas a partir del contenido de los
// asistentes (Gems). Reglas que siguen, igual que los Gems:
//   * Solo lo que dicen las normas; nada inventado.
//   * Sin nombres de documentos, resoluciones ni artículos.
//   * Para casos particulares se ofrece el botón del Gem del tema.
// Texto plano: bot.ts lo escapa para HTML. "**x**" se muestra en negrita.

export type Faq = { q: string; a: string }
export type Topic = { key: string; title: string; gem?: string; faqs: Faq[] }

export const TOPICS: Topic[] = [
  {
    key: 'sondeo',
    title: '☀️ Sondeo de verano (SICHA)',
    faqs: [
      {
        q: '¿Qué es el sondeo de verano?',
        a: 'Es una encuesta en SICHA para saber cuántos alumnos quieren llevar cada curso en verano. Puedes elegir **hasta 2 cursos** y cambiarlos hasta la hora de cierre. Usa /verano para ver la demanda y /cierre para la fecha límite.',
      },
      {
        q: '¿Llegar al mínimo asegura que se abra?',
        a: 'No. Cuando un curso llega al mínimo de interesados (normalmente 15), la facultad lo evalúa. La apertura la decide la facultad.',
      },
      {
        q: '¿Cómo se validan los prerrequisitos?',
        a: 'Tú declaras si aprobaste cada prerrequisito. Si declaras que no aprobaste uno, no puedes elegir ese curso. Declara con honestidad: la matrícula oficial sí verifica los prerrequisitos.',
      },
      {
        q: '¿SICHA reemplaza la matrícula oficial?',
        a: 'No. SICHA ayuda a planificar y coordinar. La matrícula oficial se sigue haciendo en el sistema de la UNI.',
      },
    ],
  },
  {
    key: 'matricula',
    title: '📚 Matrícula regular',
    gem: 'https://gemini.google.com/gem/1cGQIJsY6J5Wam976MEPG05gDKLsDzF0p?usp=sharing',
    faqs: [
      {
        q: '¿Cuántos créditos puedo llevar?',
        a: 'Depende de tu promedio ponderado de los **dos últimos semestres** como alumno regular:\n' +
          '• 14 a 20: hasta 28 créditos\n• 12 a menos de 14: hasta 26\n• 10 a menos de 12: hasta 24\n• 8 a menos de 10: hasta 18\n• menos de 8: hasta 15\n\n' +
          'Condiciones:\n• Para ser alumno regular necesitas al menos 12 créditos (salvo que termines la carrera ese ciclo).\n' +
          '• Si estás en riesgo académico no se usa esta tabla: tu carga la recomiendan Tutoría y la Comisión de Matrícula.\n' +
          '• Si te faltan 30 créditos o menos para egresar, puedes llevar hasta 30 (ver "Matrícula preferencial").\n' +
          '• Puedes matricularte en cursos de hasta 3 ciclos consecutivos, y debes incluir los obligatorios del ciclo más atrasado y los desaprobados dos veces.',
      },
      {
        q: '¿Cómo se asignan los turnos?',
        a: 'La matrícula regular es virtual y por **orden de mérito**, según tu promedio ponderado de los dos últimos periodos regulares cursados como alumno regular.\n\n' +
          'Antes del primer turno van el Grupo Cero (alumnos en riesgo académico, lo maneja Tutoría) y la Matrícula Preferencial (alumnos a 30 créditos o menos de egresar).',
      },
      {
        q: '¿Qué es la matrícula preferencial?',
        a: 'Es un grupo que se matricula antes del primer turno, para quienes les faltan **30 créditos o menos** para egresar (contando idioma, prácticas preprofesionales y actividades extracurriculares).\n\n' +
          '• Se pide con anticipación al Director de Escuela; la lista cierra **3 días útiles antes** de la matrícula regular.\n' +
          '• Solo se puede usar **una vez**.\n• Permite hasta 30 créditos, si no tienes un curso desaprobado dos veces. Si aún no tienes asignados los créditos de prácticas preprofesionales, se descuentan de esos 30.\n' +
          '• Puedes llevar un curso y su prerrequisito a la vez.',
      },
      {
        q: '¿Qué necesito para matricularme?',
        a: '• No tener deudas con tu facultad (libros, enseres o material de enseñanza).\n• Haber pagado el autoseguro médico.\n• Cumplir los requisitos académicos.\n\n' +
          'No son requisito: el pago del carné ni haber votado en las últimas elecciones (la multa sigue).\n\n' +
          'Si tienes una deuda económica, puedes pedir facilidades de pago a la Comisión de Matrícula con **10 días útiles** de anticipación. Pierdes esa opción si no cumpliste un compromiso similar antes.',
      },
      {
        q: '¿Qué es la matrícula rezagada?',
        a: 'Es la que se hace fuera de las fechas, durante la **primera semana de clases**.\n\n' +
          '• Se hace solo por la Oficina de Estadística de tu facultad.\n• Necesitas autorización del Director de tu Escuela, con una solicitud simple.\n• Antes debes pagar el derecho de matrícula de rezagados.\n\n' +
          'La puede pedir cualquier alumno que no pudo hacer su matrícula regular.',
      },
      {
        q: '¿Cómo hago un retiro parcial?',
        a: 'Puedes retirarte de **hasta 3 cursos**, en la plataforma ORCE, hasta el **último día útil de la quinta semana** de clases, sin excepción.\n\n' +
          'No puedes retirarte de:\n• Cursos del ciclo más atrasado.\n• Cursos desaprobados dos o más veces.\n• Un prerrequisito, si estás matriculado en él y en el curso que lo requiere.\n• Cursos matriculados en el Grupo Cero.\n\n' +
          'Recuerda que para seguir siendo alumno regular necesitas al menos 12 créditos después del retiro.',
      },
      {
        q: '¿Cuándo procede el retiro total?',
        a: 'Solo por **fuerza mayor**: accidente o enfermedad personal, o responsabilidad familiar (nuevas obligaciones por fallecimiento, accidente o enfermedad). Seguir con un trabajo que ya tenías no cuenta.\n\n' +
          '• Se pide al Decano en el formato de SIGA-ORCE, con documentos con valor legal, hasta el **último día útil de la penúltima semana** de clases.\n• Lo evalúa el Comité Directivo de tu Escuela.\n\n' +
          'No procede si ya rendiste todas las evaluaciones de algún curso, si hiciste retiro total en los dos ciclos regulares anteriores, o si tienes un curso desaprobado dos o más veces. El retiro total cuenta como una reserva de matrícula.',
      },
      {
        q: '¿Cómo reservo mi matrícula?',
        a: 'Pide la reserva al Decano por SIGA-ORCE, a más tardar **5 días hábiles antes** de la semana de matrícula, por salud, trabajo u otra razón sustentada con documentos.\n\n' +
          '• Si no te matriculas y no la pediste, ORCE la registra de oficio.\n• Máximo **3 años (6 periodos)**, seguidos o alternos; si son alternos, dentro de 5 años.\n\nPara volver necesitas reincorporarte.',
      },
      {
        q: '¿Cómo me reincorporo?',
        a: 'Aplica si hiciste retiro total, reservaste matrícula, tuviste licencia o dejaste de matricularte uno o más ciclos.\n\n' +
          '• Plazo máximo: 3 años o 6 periodos, seguidos o alternos (alternos: dentro de 5 años desde el primer ciclo que dejaste).\n• No debes tener sanción vigente.\n' +
          '• La solicitud va dirigida al Decano por la intranet de la DIRCE, hasta **10 días antes** de la matrícula.\n• Antes de matricularte pagas la reincorporación y cada ciclo no matriculado (máximo 6).\n\n' +
          'El Director de Escuela revisa tu ficha y, si corresponde, ordena el cambio de plan y las convalidaciones.',
      },
      {
        q: '¿Qué es el riesgo académico?',
        a: 'Estás en riesgo académico si desaprobaste uno o más cursos **dos o tres veces**.\n\n' +
          '• La **tutoría es obligatoria** antes de matricularte; si no vas en las fechas, no puedes matricularte.\n' +
          '• Los obligatorios desaprobados dos veces se llevan obligatoriamente el siguiente ciclo en que se dicten, con prioridad.\n' +
          '• Tutoría puede inscribirte en el Grupo Cero, en la sección de menor demanda, para asegurar tu vacante. Esos cursos no se pueden retirar.\n' +
          '• Si el curso desaprobado dos veces es electivo, puedes pedir su exoneración en las fechas de reincorporación.',
      },
      {
        q: '¿Qué cruces de horario se permiten?',
        a: 'Como excepción, entre dos cursos se aceptan:\n• Hasta **4 horas** de cruce teoría con teoría.\n• Hasta **2 horas** de cruce teoría con práctica o laboratorio.\n• O hasta 2 h teoría con práctica/laboratorio más 2 h teoría con teoría.\n\n' +
          'No se aceptan cruces entre prácticas o laboratorios de dos cursos.',
      },
      {
        q: '¿Qué pasa si mi electiva tiene pocos inscritos?',
        a: 'Puedes llevar electivas cuando apruebas los 5 primeros ciclos (o créditos equivalentes) y cumples su prerrequisito.\n\n' +
          'En la semana de verificación se eliminan las electivas con pocos inscritos: primero las de hasta 3, al tercer día las que siguen con 4 y al quinto día las que siguen con 5. Puedes cambiarte a otra electiva con vacantes hasta el quinto día; si no eliges, tu matrícula se reduce.',
      },
      {
        q: '¿Qué necesito para un traslado interno?',
        a: 'Haber aprobado por lo menos **40 créditos** y tener un promedio ponderado mínimo de **12**. Se hace en las fechas del calendario académico de la facultad.',
      },
    ],
  },
  {
    key: 'extra',
    title: '🧮 Horas extracurriculares',
    gem: 'https://gemini.google.com/gem/1eFd-EGredll9U3l6848EXwBfdDjtZwrM?usp=sharing',
    faqs: [
      {
        q: '¿Cuántas horas necesito?',
        a: 'Necesitas **80 horas como mínimo**, que equivalen a **1 crédito extracurricular** obligatorio.\n\n' +
          '• Debes hacer al menos **3 actividades de tipos diferentes**.\n• Pueden ser en la UNI o en instituciones públicas o privadas de reconocido prestigio.\n• Cada actividad debe estar certificada indicando sus horas.\n\n' +
          'Aplica a quienes ingresaron desde el periodo 2014-II. Excepción: quienes estuvieron matriculados hasta 2014-I pueden hacer 1 sola actividad, pero igual deben cumplir las 80 horas.',
      },
      {
        q: '¿Qué tipos de actividades valen y cuántas horas?',
        a: 'Máximo de horas que se reconocen por tipo:\n' +
          '• Actividades artísticas (música, teatro, literatura, artes visuales, folklore…): 25 h\n• Actividad física y deporte: 25 h\n• Cursos, conferencias y talleres: **40 h**\n' +
          '• Actividades científicas (concursos científicos y tecnológicos; participar en toda una investigación; proyecto propio reconocido por la Unidad de Investigación): 25 h\n' +
          '• Proyección social y extensión cultural: 25 h\n• Cursos de desarrollo personal (comunicación, liderazgo, coaching, emprendimiento…): 25 h\n\n' +
          'Ejemplo: un curso certificado de 60 h solo aporta 40 h reconocibles. No se suman todas las horas del certificado.',
      },
      {
        q: '¿Qué requisitos deben cumplir los certificados?',
        a: '• Deben indicar las **horas** de participación. Los que solo dicen "participó" no cuentan.\n• Deben estar **fedateados** por el fedatario de la UNI, el de la FIEECS o un notario.\n' +
          '• Los cursos de perfeccionamiento profesional de instituciones externas deben tener **nota**.\n' +
          '• Para cursos o programas presenciales u online adjunta la convocatoria, los datos de la institución, el contenido, la programación y/o el número de horas.\n' +
          '• Si organizaste cursos o eventos académicos, necesitas el aval de tu Escuela u otra dependencia designada (cuenta como proyección social).',
      },
      {
        q: '¿Valen los congresos?',
        a: 'Solo si fuiste **expositor** de una ponencia, **ganador** de un premio de investigación u **organizador** del congreso, y el certificado indica ese tipo de participación. La simple asistencia no cuenta.\n\nLos minicursos dentro de un congreso valen si el certificado indica las horas.',
      },
      {
        q: '¿Puedo hacerlas en una institución externa?',
        a: 'Sí. Si es una institución **privada o pública**, debes presentar una solicitud al Decano **antes de empezar** la actividad para que dé su conformidad. Un certificado externo no se reconoce automáticamente.',
      },
      {
        q: '¿Y en una unidad u oficina de la FIEECS?',
        a: '• Necesitas autorización previa del Jefe o Director de la unidad.\n• La actividad debe ser de uno de los tipos reconocidos.\n• La unidad lleva un registro de tus horas.\n• Al terminar, presentas un informe con el registro de horas; el Jefe o Director lo firma y se emite tu constancia.',
      },
      {
        q: '¿Y si estoy en una asociación estudiantil?',
        a: 'En la facultad se reconocen el Centro de Estudiantes, los Centros Culturales y los Círculos Académicos.\n\n' +
          '• Los miembros del comité directivo responsables directos de la mayoría de actividades (hasta 3) pueden pedir **1 crédito**, acreditando al menos 3 tipos de actividades en su informe, con informe favorable del profesor asesor.\n' +
          '• Los demás directivos y los colaboradores (miembros activos) presentan un informe y pueden recibir una constancia por **30 horas**.\n• El informe lo revisa y firma el Jefe de Extensión Cultural y Proyección Social o el asesor.',
      },
      {
        q: '¿Cómo solicito el crédito?',
        a: '1. Presenta una solicitud al **Decano** por Mesa de Partes, con los documentos que sustentan tus actividades (o el informe favorable del asesor, si eres de una asociación).\n' +
          '2. El Decano la envía a la Comisión de Bienestar y Proyección Social, que la evalúa.\n3. Si procede, pasa a tu Escuela, que asigna el código del curso según tu plan.\n4. La Escuela tramita la convalidación ante ORCE.\n\n' +
          'Si eres de una asociación, adjunta: solicitud de convalidación, informe de actividades y tu avance curricular.',
      },
      {
        q: '¿Qué actividades no se reconocen?',
        a: '• Las realizadas en organizaciones religiosas que no tengan carácter académico, profesional o de proyección social.\n• Las que no tengan certificado, salvo que estén avaladas por un notario público.\n\nLos casos no previstos los resuelve la Comisión de Bienestar y Proyección Social.',
      },
    ],
  },
  {
    key: 'semilleros',
    title: '🔬 Semilleros de investigación',
    gem: 'https://gemini.google.com/gem/15hcuYcxldiB1n3gHl3BeoKGAZcZ7_rD5?usp=sharing',
    faqs: [
      {
        q: '¿Qué es un semillero?',
        a: 'Es un espacio de investigación formativa: estudiantes de pregrado y posgrado de la FIEECS que, guiados por un docente de la FIEECS, desarrollan proyectos de investigación (con o sin financiamiento) en las líneas de investigación de la facultad y la universidad.',
      },
      {
        q: '¿Cómo creo uno?',
        a: '1. Reúne al menos **4 estudiantes** interesados en una línea de investigación de las Escuelas.\n2. Elijan la línea y un **docente asesor** (coordinador).\n3. Firmen el acta de constitución.\n' +
          '4. El estudiante coordinador lo registra en la plataforma del Vicerrectorado de Investigación (vriproyectos.uni.edu.pe) con: acta de constitución, cartas de compromiso del docente y del estudiante coordinador, registro de inscripción, plan de trabajo anual y ODS. Los formatos están en la sección Concursos de esa plataforma.\n\n' +
          'Luego la DIGI da conformidad, la Unidad de Investigación lo ratifica y el Consejo de Facultad lo aprueba por resolución. La vigencia es de **1 año**.',
      },
      {
        q: '¿Qué roles hay?',
        a: '• Docente coordinador: docente de la FIEECS que dirige el semillero y responde por sus ingresos.\n• Docente colaborador: docente de la UNI que da asesoría especializada.\n• Docente extranjero: investigador de una universidad internacional.\n• Asistente: egresados, graduados o estudiantes de posgrado (mentorías y publicaciones).\n' +
          '• Estudiante coordinador y estudiante secretario: alumnos FIEECS con matrícula regular **del V al VIII ciclo**.\n• Estudiantes semillas: alumnos con matrícula regular; pueden ser de otras facultades.',
      },
      {
        q: '¿Qué beneficios tiene?',
        a: '• Subvención económica **cuando haya un proyecto financiable** por la UNI o por instituciones con convenio (no está garantizada).\n• Un ambiente para investigar y uso de equipos de la Unidad de Investigación.\n• Participar en eventos nacionales e internacionales y representar a la FIEECS o la UNI.\n• Ser coautor de las publicaciones de la investigación.',
      },
      {
        q: '¿Qué debe entregar el semillero?',
        a: '• Informe **parcial (semestral)** e informe **final (anual)** a la Unidad de Investigación, firmados por el docente coordinador y todos los integrantes, registrados en la plataforma del Vicerrectorado.\n• Una **ponencia o póster** en el evento de la Unidad de Investigación.\n• El **libro de actas** firmado por el docente.\n\nAdemás: reunirse al menos una vez al mes y rendir cuentas de los gastos.',
      },
      {
        q: '¿Cuándo se disuelve?',
        a: 'Solo lo disuelve el Director de la Unidad de Investigación cuando:\n• El estudiante coordinador no presenta el libro de actas durante un semestre.\n• Un integrante comete una falta de integridad científica o administrativa comprobada.\n• Lo pide el docente coordinador con aprobación de los integrantes.\n• No se envían los informes o avances por más de 10 días.\n\nConsultas: iecos@uni.edu.pe',
      },
    ],
  },
  {
    key: 'asociaciones',
    title: '🤝 Asociaciones estudiantiles',
    gem: 'https://gemini.google.com/gem/1eapugSBnfoG-1qLgpktU270rtA5La1ev?usp=sharing',
    faqs: [
      {
        q: '¿Qué tipos de asociaciones hay?',
        a: '• Asociaciones adscritas a una Facultad.\n• Asociaciones interdisciplinarias o multifacultad, adscritas al Rectorado.\n\nEl reconocimiento institucional no aplica a Centros de Estudiantes, ACUNI ni Tercios Estudiantiles.',
      },
      {
        q: '¿Qué requisitos piden para el reconocimiento?',
        a: 'Condiciones:\n• La Junta Directiva debe tener matrícula regular y promedio acumulado aprobatorio.\n• Los miembros activos deben tener promedio aprobatorio en los 2 últimos semestres.\n\n' +
          'Documentos:\n1. Carta al Decano (o al Rector) firmada por el Presidente y el Vicepresidente (o el Secretario). El Presidente debe ser alumno regular de al menos **cuarto ciclo** o su equivalente en créditos.\n' +
          '2. Lista de miembros activos (nombres, código, ciclo, especialidad y responsabilidades); para la Junta, también cargo, correo y teléfono.\n3. Estatuto aprobado por al menos **dos tercios** en Asamblea General, con acta y firmas.\n' +
          '4. Profesor asesor (y, si se quiere, un accesitario) aprobado en Asamblea.\n5. Opcional: un egresado de apoyo aprobado en Asamblea.',
      },
      {
        q: '¿Cómo es el proceso?',
        a: '1. Entregas la solicitud y los requisitos al Decano (o al Rector).\n2. Este la envía al Consejo de Facultad (o Universitario), que debe verla en un plazo **no mayor de dos consejos consecutivos**.\n3. El Presidente es invitado a exponer.\n4. El Consejo aprueba si la asociación contribuye al desarrollo de los estudiantes.\n\nSi la niegan, puedes presentar reconsideración y apelación. Cualquier cambio de miembros, estatuto o asesor debe comunicarse al Decano o Rector.',
      },
      {
        q: '¿Qué beneficios tiene una asociación reconocida?',
        a: '• Uso gratuito de salones, auditorios y servicios básicos para actividades gratuitas en horario normal.\n• Ayudas económicas y logísticas **según el presupuesto** disponible.\n• Solicitar un espacio en la Facultad o Universidad (en la medida de lo posible).\n' +
          '• Sus miembros pueden pedir hasta **1 crédito extracurricular**, con informe favorable del profesor asesor.\n• Los miembros activos pueden recibir certificados por su labor.',
      },
      {
        q: '¿Qué obligaciones tiene?',
        a: '• Presentar un **informe semestral** de actividades al Decano o Rector.\n• Si recibe apoyo económico o genera ingresos: balance técnico y económico con boletas o facturas, **hasta un mes** después del evento.\n' +
          '• Conservar las actas de reuniones y asambleas.\n• Participar en actividades oficiales y cuidar los espacios y equipos (paga daños).\n• Los bienes cedidos o comprados con recursos de la UNI son de la UNI.',
      },
      {
        q: '¿Cuándo se pierde el reconocimiento?',
        a: '• Paralización de actividades de al menos **1 año**, comprobada por una comisión.\n• Prácticas contra el patrimonio de la UNI, la moral o la ética.\n• No presentar **dos informes semestrales consecutivos**.\n• No sustentar los informes técnico-económicos, con indicios de malversación.',
      },
    ],
  },
]
