// Preguntas frecuentes de Negrita, escritas a partir del contenido de los
// asistentes (Gems). Reglas que siguen, igual que los Gems:
//   * Solo lo que dicen las normas; nada inventado.
//   * Sin nombres de documentos, resoluciones ni artículos.
//   * Para casos particulares se ofrece el botón del Gem del tema.
//   * Si una norma cambió, vale la modificación más reciente. ORCE ahora se llama DIRCE.
//   * Las preguntas nuevas van al final de su tema: los botones de mensajes ya enviados
//     guardan la posición de la pregunta (faq:tema:posición).
// Texto plano: bot.ts lo escapa para HTML. "**x**" se muestra en negrita.

export type Faq = { q: string; a: string }
export type Topic = { key: string; title: string; gem?: string; faqs: Faq[] }

export const TOPICS: Topic[] = [
  {
    key: 'sondeo',
    title: '☀️ SICHA: sondeo y horarios',
    faqs: [
      {
        q: '¿Qué es el sondeo de verano?',
        a: 'Es la encuesta de SICHA para saber cuántos alumnos quieren llevar cada curso en verano. Eliges tus cursos, **hasta 2**.\n\n' +
          'Son dos sondeos:\n• **Sondeo 1:** muestra qué cursos tienen demanda. Marcas cada uno como **sí o sí** u **opcional**.\n• **Sondeo 2:** decides si llevas o no cada curso, ya con el docente, el horario y el precio que vayan saliendo.\n\n' +
          'Puedes cambiar tu elección hasta el cierre. Usa /verano para ver la demanda y /cierre para la fecha límite.',
      },
      {
        q: '¿Llegar al mínimo asegura que se abra?',
        a: 'No. El mínimo suele ser de 15 alumnos, pero puede variar por curso. Además del mínimo, el curso necesita un docente confirmado; sin docente no se abre.\n\nLa decisión final sale después de cerrar el sondeo 2.',
      },
      {
        q: '¿Cómo se validan los prerrequisitos?',
        a: 'Tú declaras si aprobaste cada prerrequisito. Si no lo aprobaste, no puedes elegir ese curso. Tampoco puedes elegir juntos un curso y su prerrequisito.\n\nDeclara con honestidad: la matrícula oficial sí verifica los prerrequisitos.',
      },
      {
        q: '¿SICHA reemplaza la matrícula oficial?',
        a: 'No. SICHA ayuda a planificar: el horario que publica es un **horario guía**. La sección real te la asigna la matrícula oficial, que se hace en la página de la UNI.',
      },
      {
        q: '¿Qué significa «sí o sí» y «opcional»?',
        a: '**Sí o sí:** llevarás el curso con seguridad.\n**Opcional:** lo llevarías, pero todavía no es seguro.\n\nLos dos cuentan para llegar al mínimo. Solo se marca en el sondeo 1; en el sondeo 2 decides si lo llevas o no.',
      },
      {
        q: '¿Qué pasa si no respondo el sondeo 2?',
        a: 'Si votaste en el sondeo 1, sigues contando en los cursos que elegiste. Si ya no quieres uno, entra al sondeo 2, marca «No lo llevo» y guarda.\n\nTambién puedes participar en el sondeo 2 aunque no hayas votado en el primero.',
      },
      {
        q: '¿Qué pasa si mi curso no se abre?',
        a: 'Te llega un aviso en SICHA. Apenas cierra el sondeo 2 empieza un plazo corto, que puede ser de pocas horas, para pasarte a otro curso que sí se abre o decidir que no llevarás ninguno. Mira hasta qué hora en /cierre.\n\nSi no respondes, te quedas solo con tus otros cursos que sí se abren.',
      },
      {
        q: '¿Cómo confirmo que llevaré el curso?',
        a: 'Cuando se sabe qué cursos se abren, entras a SICHA y pulsas **Confirmar** o **Descartar** en cada uno. Lo envías una sola vez y ya no se cambia. Si no respondes a tiempo, sales de la lista.\n\nDespués se revisa qué cursos llegan al mínimo. Si sigues en alguno, en SICHA aparece el enlace a un **formulario de Google** donde envías tus datos para la orden de pago y tu **consentimiento de pago firmado**. El tercio estudiantil revisa tu firma y quedas confirmado. Si no lo envías, sales de la lista.\n\nEn un curso con carta tu lugar ya es fijo, pero igual envía el formulario.',
      },
      {
        q: '¿Cómo se calcula el precio que veo?',
        a: 'Es un **estimado de SICHA**: el costo total del curso (8 semanas × horas por semana × costo de la hora) dividido entre **todos los alumnos que lo eligieron** hasta ese momento. Baja si se suman alumnos y sube si alguno se va.\n\n' +
          'No es el monto oficial. La facultad aprueba lo que se paga y lo calcula con el mínimo de alumnos de la sección, así que puede ser distinto. Míralo en /precios.',
      },
      {
        q: '¿Por qué no me aparecen todos los cursos?',
        a: 'En verano ves los cursos de tu escuela hasta tu ciclo relativo, que sale de tus créditos aprobados. Los electivos aparecen desde el 6.º ciclo relativo. A veces se permite adelantar: ahí ves también los del ciclo siguiente (en 5.º, también los electivos) y puedes elegir uno solo.\n\nSi escribiste mal los créditos que esperas aprobar, puedes corregirlos hasta que cierre el sondeo.',
      },
      {
        q: '¿Cómo entro a SICHA?',
        a: 'Con el botón **Entrar con Google** y tu correo **@uni.pe**. No hay registro ni contraseña.\n\nSi tu correo no tiene acceso, escribe a tercio.fieecs@uni.edu.pe.',
      },
      {
        q: '¿Cómo pido un cambio de horario en el ciclo regular?',
        a: 'Cuando el ciclo regular está activo, SICHA muestra el horario del ciclo regular anterior como referencia. Tocas una clase y propones otro día u hora, con la misma duración.\n\nLa secretaría ve qué cambio piden más, acepta o rechaza, y te llega un aviso. El horario final se publica en SICHA.',
      },
    ],
  },
  {
    key: 'verano',
    title: '🎓 Reglas de los cursos de verano',
    faqs: [
      {
        q: '¿Cuándo empiezan los cursos de verano 2027?',
        a: 'Al 26 de diciembre de 2026 la universidad todavía **no publica el cronograma** de verano 2027. Lo aprueba el Consejo Universitario.\n\n' +
          'Como referencia, para el verano 2026 se previó al inicio:\n• Matrícula: 8 al 10 de enero.\n• Clases: desde el 12 de enero.\n• Evaluaciones finales: 2 al 7 de marzo.\n• Cierre de notas: 11 de marzo.\n\n' +
          'Son fechas del año pasado: las de 2027 pueden ser distintas.',
      },
      {
        q: '¿Quién decide qué cursos se abren?',
        a: 'La facultad. En la primera semana de enero la Escuela propone los cursos, y el Consejo de Facultad aprueba las fechas, los horarios, los docentes, el costo de la hora, el mínimo de alumnos y el monto a pagar.\n\n' +
          'Ese acuerdo se envía al Vicerrectorado Académico a más tardar la **segunda semana de enero**. Si la facultad no cumple el plazo, no puede dictar los cursos.\n\nEl sondeo de SICHA ayuda a ver qué cursos tienen demanda.',
      },
      {
        q: '¿Cuántos cursos puedo llevar en verano?',
        a: 'En el sondeo de SICHA eliges **hasta 2 cursos**.\n\nSon los cursos de nivelación académica: sirven para completar los que te faltan hasta tu ciclo relativo. Si se permite adelantar, solo **uno** de los dos puede ser del ciclo siguiente.',
      },
      {
        q: '¿Qué necesito para matricularme en verano?',
        a: '• Haber aprobado los prerrequisitos del curso.\n• Pagar el curso y enviar el recibo desde tu correo UNI a la Oficina de Estadística de la facultad.\n\n' +
          'La matrícula se hace en la intranet del alumno de la DIRCE, salvo que la facultad coordine otra plataforma. Votar en SICHA no te matricula.',
      },
      {
        q: '¿Qué cursos debo llevar primero?',
        a: 'La matrícula de verano sigue este orden:\n' +
          '1. Uno o dos cursos desaprobados **tres veces**.\n2. Uno o dos desaprobados **dos veces**.\n3. Uno desaprobado dos veces y otro desaprobado una vez.\n4. Uno desaprobado dos veces y otro por primera vez.\n' +
          '5. Uno o dos desaprobados una vez.\n6. Uno desaprobado una vez y otro por primera vez.\n7. Uno o dos por primera vez, hasta tu ciclo relativo.\n8. **Un solo curso** por primera vez del ciclo siguiente a tu ciclo relativo, incluidos electivos.\n\n' +
          'En los casos 3, 4 y 6 es obligatorio llevar el curso desaprobado más veces. Se empieza por los ciclos más atrasados. Si no cumples estas reglas, te pueden anular la matrícula.',
      },
      {
        q: '¿Cuánto dura y cómo son las clases?',
        a: 'Dura **8 semanas**, con las mismas horas totales y la misma exigencia que un ciclo regular.\n\n' +
          '• Clases de lunes a sábado, con un máximo de 4 horas por curso al día.\n• Las clases pueden ser presenciales o semipresenciales.\n• Las evaluaciones y los laboratorios son presenciales.',
      },
      {
        q: '¿Hay examen sustitutorio en verano?',
        a: '**No.** En verano no hay examen sustitutorio.\n\nSi el curso tiene cuatro o más prácticas o laboratorios, el promedio se saca con el 75 % de las mejores notas. Tienes **72 horas** para reclamar una nota desde que se sube a la plataforma de la DIRCE.',
      },
      {
        q: '¿Qué pasa si desapruebo un curso de verano?',
        a: 'No se registra en tu avance curricular y **no cuenta** como una desaprobación más para la suspensión.\n\nEso sí: debes matricularte obligatoriamente en ese curso en el ciclo regular siguiente.',
      },
      {
        q: '¿Cuánto cuesta un curso de verano?',
        a: 'Los cursos de verano los pagan los alumnos que los llevan. El **monto oficial** lo aprueba el Consejo de Facultad cada verano y sale de:\n\n' +
          '**8 semanas × horas por semana × costo de la hora ÷ mínimo de alumnos de la sección**\n\n' +
          'Lo que ves en /precios es un **estimado de SICHA**, no el monto oficial.',
      },
      {
        q: '¿Y si no se llega al mínimo de alumnos?',
        a: 'El curso no se dicta y se devuelve el dinero a quienes ya pagaron.\n\nExcepción: puede dictarse si **todos** los matriculados aceptan repartirse el costo total del curso. Para eso presentan una carta; en SICHA el curso sale «con carta» y, si figuras en ella, ya no puedes quitarlo. Si lo eliges después, envía a tercio.fieecs@uni.edu.pe la carta completa, contigo incluido, antes de que cierre el sondeo 2: sin eso no cuentas en el curso.',
      },
      {
        q: '¿Puedo llevar verano si vuelvo de una suspensión?',
        a: 'Sí, pero solo en los cursos que causaron tu suspensión por bajo rendimiento, y después de cumplirla.\n\nAntes debes **reincorporarte** dentro de los días de matrícula de los cursos de verano.',
      },
      {
        q: '¿Y si termino la carrera en verano?',
        a: 'Se considera que terminaste tu plan de estudios en el ciclo regular **inmediato anterior**.',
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
          '• Puedes pedir llevar un curso y su prerrequisito a la vez si tu promedio de los dos últimos ciclos regulares es 10 o más. Lo autoriza tu Escuela.',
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
        a: 'Puedes retirarte de **hasta 3 cursos**, en la plataforma de la DIRCE, hasta el **último día útil de la quinta semana** de clases, sin excepción.\n\n' +
          'No puedes retirarte de:\n• Cursos del ciclo más atrasado.\n• Cursos desaprobados dos o más veces.\n• Un prerrequisito, si estás matriculado en él y en el curso que lo requiere.\n• Cursos matriculados en el Grupo Cero.\n\n' +
          'Recuerda que para seguir siendo alumno regular necesitas al menos 12 créditos después del retiro.',
      },
      {
        q: '¿Cuándo procede el retiro total?',
        a: 'Se pide en la plataforma de la DIRCE hasta **una semana antes de los exámenes parciales** y procede de oficio, sin sustentar un motivo.\n\n' +
          'No procede si:\n• Ya rendiste todas las evaluaciones de algún curso.\n• Llegaste al ciclo con un curso desaprobado dos o más veces.\n\n' +
          '**Excepción:** por enfermedad grave de un familiar directo (padres o hijos), certificada por el Centro Médico de la UNI, el MINSA o EsSalud, se puede pedir hasta una semana antes de los exámenes finales. Lo evalúa tu Escuela.\n\n' +
          'Las fechas exactas salen en el calendario académico: en el 2026 la intranet lo recibió de la semana 5 a la 14, con autorización de tu Escuela. Confirma tu caso con ella.\n\nPuede pedirlo otra persona con carta poder simple. El retiro total cuenta como una reserva de matrícula.',
      },
      {
        q: '¿Cómo reservo mi matrícula?',
        a: 'Pide la reserva al Decano por la plataforma de la DIRCE, a más tardar **5 días hábiles antes** de la semana de matrícula, por salud, trabajo u otra razón sustentada con documentos.\n\n' +
          '• Si no te matriculas y no la pediste, la DIRCE la registra de oficio.\n• Máximo **3 años (6 periodos)**, seguidos o alternos; si son alternos, dentro de 5 años.\n\nPara volver necesitas reincorporarte.',
      },
      {
        q: '¿Cómo me reincorporo?',
        a: 'Aplica si hiciste retiro total, reservaste matrícula, tuviste licencia o dejaste de matricularte uno o más ciclos.\n\n' +
          '• Plazo máximo: 3 años o 6 periodos, seguidos o alternos (alternos: dentro de 5 años desde el primer ciclo que dejaste).\n• No debes tener sanción vigente.\n' +
          '• La solicitud va dirigida al Decano por la intranet de la DIRCE, con al menos **10 días útiles** de anticipación a la semana de matrícula.\n• Antes de matricularte pagas la reincorporación y cada ciclo no matriculado (máximo 6).\n\n' +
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
        a: 'Haber aprobado por lo menos **40 créditos** y tener un promedio ponderado mínimo de **11**. Se hace en las fechas del calendario académico de la facultad.',
      },
      {
        q: '¿Qué pasa si desapruebo un curso tres veces?',
        a: 'Te separan de la universidad por **un año**. Al volver solo puedes matricularte en un máximo de **2** de los cursos desaprobados tres veces, y debes aprobarlos todos para seguir de manera regular.\n\n' +
          'Si desapruebas el mismo curso por cuarta vez, el retiro es definitivo. Puedes apelar en los **15 días hábiles** siguientes a la notificación.',
      },
    ],
  },
  {
    key: 'evaluacion',
    title: '📝 Notas y exámenes',
    faqs: [
      {
        q: '¿Cuál es la nota mínima para aprobar?',
        a: 'La nota mínima aprobatoria es **10**. La nota final se corta al primer decimal, **sin redondeo**: un 9.96 queda en 9.9.\n\nUna evaluación que no rindes vale 00.',
      },
      {
        q: '¿Quién puede dar el examen sustitutorio?',
        a: 'Quien tenga promedio de prácticas o trabajos de **6 o más**. Es opcional y evalúa todo el curso.\n\n' +
          'Reemplaza al examen que no diste o, si diste los dos, al que menos te favorece.\n\nEn los cursos sin prácticas en su sistema de evaluación, el promedio que se mira es el de los exámenes parcial y final.\n\nEn los cursos de verano no hay sustitutorio.',
      },
      {
        q: '¿Cómo reclamo la nota de un examen?',
        a: 'Tienes **3 días útiles** desde que se publican los resultados. Deja tu examen en la Oficina de Estadística y llena el formato de reclamo.\n\n' +
          '**No retires el examen** antes: si te lo llevas, ya no se acepta el reclamo.\n\nSi no estás de acuerdo con la respuesta, puedes pedir otra revisión a tu Escuela, que resuelve en un máximo de 5 días hábiles. Los reclamos de prácticas los norma cada facultad.',
      },
      {
        q: '¿Cuándo deben publicar las notas?',
        a: '• Examen parcial, prácticas o trabajos: **5 días hábiles**.\n• Examen final o sustitutorio: **3 días hábiles**.\n\nEn verano son 3 y 2 días hábiles.',
      },
      {
        q: '¿Qué necesito para entrar a un examen?',
        a: 'Tu documento de identidad o carné universitario vigente. Puedes entrar hasta **15 minutos** después de iniciada la prueba y no puedes salir antes de terminarla, salvo fuerza mayor.',
      },
      {
        q: '¿Qué pasa si me descubren copiando?',
        a: 'La evaluación se califica con **A0**, que no se puede reemplazar con el sustitutorio, además de las medidas disciplinarias.\n\nLa suplantación se sanciona con la suspensión de un periodo académico, también para quien se deja suplantar. Si se repite, con la expulsión.',
      },
      {
        q: '¿Qué es el examen de regularización?',
        a: 'Es para quienes ya cursaron el **décimo ciclo** y deben **hasta 2 cursos** que llevaron y no aprobaron. El curso debe ser de 9.º o 10.º ciclo, o llevado en tus dos últimos periodos.\n\n' +
          'Requisitos: haber rendido al menos el 50 % de las evaluaciones, tener nota de 6 o más en el curso y pagar el derecho.\n\n' +
          'Se pide hasta **5 meses** después de haber llevado el curso. Si desapruebas, puedes dar una segunda evaluación dentro de los 2 meses siguientes. Después de esa, toca matricularse en el curso.',
      },
      {
        q: '¿Qué fechas quedan del ciclo 2026-2?',
        a: '• Exámenes sustitutorios: del 21 al 30 de diciembre de 2026.\n• Fecha límite para reclamos: 5 de enero de 2027.\n• Cierre del ciclo: 8 de enero de 2027.\n\nSon las fechas del calendario de la universidad; tu facultad puede ajustar su programación.',
      },
    ],
  },
  {
    key: 'tramites',
    title: '📄 Constancias y certificados',
    faqs: [
      {
        q: '¿Cómo pido mi certificado de estudios?',
        a: 'En línea, desde la intranet del alumno (INTRALU):\n1. Sube una foto tamaño carné en JPG, a color y con fondo blanco (240 × 288 píxeles, 300 dpi, de 40 a 50 KB).\n2. Registra la solicitud y elige la escala de notas.\n3. Paga en línea.\n\n' +
          'Te avisan al correo institucional y lo descargas con firma digital. Si lo necesitas en físico, se recoge en la DIRCE.\n\n¿Sin acceso a INTRALU? Escribe a mesadeayuda.dirce@uni.edu.pe.',
      },
      {
        q: '¿Cómo pido una constancia de matrícula?',
        a: 'Con una solicitud dirigida al Decano y el pago del derecho de trámite. Sale en unos **5 días hábiles**.',
      },
      {
        q: '¿Y una constancia de orden de mérito?',
        a: 'Con una solicitud simple dirigida al Decano. Es **gratuita** y sale en unos 5 días hábiles.',
      },
      {
        q: '¿Cómo obtengo la constancia de egresado?',
        a: 'Primero debes completar todos los cursos y créditos de tu plan, incluidas las actividades extracurriculares, las prácticas preprofesionales y el idioma en nivel intermedio, y no tener deudas ni sanciones.\n\n' +
          'Luego se pide en INTRALU con una foto tamaño carné y el pago en línea. Si tu reporte muestra un adeudo que no corresponde, pide a tu Escuela que lo corrija.',
      },
      {
        q: '¿Cuánto cuestan los trámites?',
        a: 'Estos son los montos de la última lista oficial que tenemos (fines del 2024):\n\n' +
          '• Constancia de matrícula: S/ 16.00\n• Constancia de orden de mérito: gratuita\n• Constancia de egresado: S/ 80.00\n• Matrícula rezagada: S/ 26.00\n• Reincorporación: S/ 42.00, más cada ciclo no matriculado\n' +
          '• Traslado interno: S/ 125.20\n• Examen de regularización: S/ 53.00\n\n' +
          'Pueden haber cambiado. Antes de pagar, revisa el monto que aparece en INTRALU o consulta en la DIRCE.',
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
          'También cuentan las ayudantías en talleres para alumnos en riesgo académico y en laboratorios o gabinetes; consulta en tu Escuela cuántas horas te reconocen.\n\n' +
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
        a: '1. Inscríbete en la intranet del alumno (INTRALU) hasta la **semana 7** del ciclo en que lo pedirás.\n2. Sube ahí tus certificados en PDF. Puedes ir registrándolos desde el primer ciclo.\n3. Tu Escuela revisa, pone la nota y aprueba. La DIRCE verifica el registro.\n\n' +
          'La nota es **15**, o **17** si representaste a la UNI en una competencia interuniversitaria. No entra en tu promedio ponderado.\n\n' +
          '⚠️ La inscripción cuenta como una matrícula: si te inscribes y no cumples, queda como desaprobado.\n\n' +
          'La facultad también pide una solicitud al **Decano** por Mesa de Partes con los documentos que sustentan tus actividades. Si eres de una asociación, adjunta el informe de actividades y tu avance curricular. Confirma con tu Escuela qué debes presentar en físico.',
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
        a: 'Es un espacio de investigación formativa: estudiantes de pregrado y posgrado de la FIEECS que, con la asesoría de un docente de la FIEECS, desarrollan proyectos de investigación (con o sin financiamiento) en las líneas de investigación de la facultad y la universidad.',
      },
      {
        q: '¿Cómo creo uno?',
        a: '1. Reúne al menos **4 estudiantes** interesados en una línea de investigación de las Escuelas.\n2. Elijan la línea y un **docente asesor** (coordinador).\n3. Firmen el acta de constitución.\n' +
          '4. El estudiante coordinador lo registra en la plataforma del Vicerrectorado de Investigación (vriproyectos.uni.edu.pe) con: acta de constitución, cartas de compromiso del docente y del estudiante coordinador, registro de inscripción, plan de trabajo anual y ODS. Los formatos están en la sección Concursos de esa plataforma.\n\n' +
          'Luego la DIGI da conformidad, la Unidad de Investigación lo ratifica y el Decanato lo oficializa. La vigencia es de **1 año**.\n\n' +
          'El registro solo se abre por convocatoria. La de los semilleros 2027 fue del 2 al 11 de noviembre de 2026; para la siguiente, consulta a iecos@uni.edu.pe.',
      },
      {
        q: '¿Qué roles hay?',
        a: '• Docente coordinador: docente de la FIEECS que asesora el semillero, sus proyectos y el uso de sus recursos.\n• Docente colaborador: docente de la UNI que da asesoría especializada.\n• Docente extranjero: investigador de una universidad internacional.\n• Asistente: egresados, graduados o estudiantes de posgrado (mentorías y publicaciones).\n' +
          '• Estudiante coordinador y estudiante secretario: alumnos FIEECS con matrícula regular **del V al VIII ciclo**.\n• Estudiantes semillas: alumnos **del I al VIII ciclo** con matrícula regular; pueden ser de otras facultades.',
      },
      {
        q: '¿Qué beneficios tiene?',
        a: '• Subvención económica **cuando haya un proyecto financiable** por la UNI o por instituciones con convenio (no está garantizada).\n• Un ambiente para investigar y uso de equipos de la Unidad de Investigación.\n• Participar en eventos nacionales e internacionales y representar a la FIEECS o la UNI.\n• Ser coautor de las publicaciones de la investigación.',
      },
      {
        q: '¿Qué debe entregar el semillero?',
        a: '• Informe **parcial (semestral)** e informe **final (anual)** a la Unidad de Investigación, firmados por el docente coordinador y todos los integrantes, registrados en la plataforma del Vicerrectorado.\n• Una **ponencia o póster** en el evento de la Unidad de Investigación.\n• El **libro de actas** firmado por el docente.\n\nAdemás: reunirse una vez al mes y, si recibe financiamiento, rendir cuentas de los gastos.',
      },
      {
        q: '¿Cuándo se disuelve?',
        a: 'Solo lo disuelve el Director de la Unidad de Investigación cuando:\n• El estudiante coordinador no presenta el libro de actas durante un semestre.\n• Un integrante comete una falta comprobada de integridad científica o administrativa que compromete a todo el semillero, y este no deslinda responsabilidades.\n• Lo pide el docente coordinador con aprobación de los integrantes.\n• No se envían los informes o avances por más de 10 días.\n\nConsultas: iecos@uni.edu.pe',
      },
      {
        q: '¿Cómo renuevo un semillero que ya existe?',
        a: 'Para ratificarlo basta con subir el informe de actividades a la plataforma del Vicerrectorado de Investigación (vriproyectos.uni.edu.pe). No hace falta registrarlo de nuevo.',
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
          '• En la FIEECS, hasta 3 directivos responsables de la mayoría de actividades pueden pedir **1 crédito extracurricular**, con informe favorable del asesor. Los demás miembros activos pueden recibir una constancia por 30 horas.\n• Los miembros activos pueden recibir certificados por su labor.',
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
