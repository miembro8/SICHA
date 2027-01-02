# Base de datos de SICHA (Supabase / PostgreSQL)

Todo el esquema vive aquí, versionado. Para crear la base desde cero se aplican
las migraciones en orden (`supabase db push` o el conector de Supabase).

| Migración | Qué contiene |
|---|---|
| `0100_base_usuarios` | Roles, escuelas, departamentos y perfiles. Los perfiles nuevos salen de `accesos` (ver `20261225200000`). |
| `0200_plan_de_estudios` | Catálogo de cursos, planes EPIES y EPIEC, prerrequisitos por plan y rangos de ciclo relativo. |
| `0300_periodos_y_alumnos` | Periodos con hora de cierre del sondeo, créditos del Excel, deudas y banco de exámenes (estas dos se quitaron en `20261225190000_quitar_sin_uso`). |
| `0400_ciclo_verano` | Sondeo (máx. 2 cursos), mínimo configurable por curso, 40 por sección, demanda en tiempo real. |
| `0500_ciclo_regular_horarios` | Aulas, secciones, bloques de horario (histórico y vigente), versiones publicadas, propuestas del docente, solicitudes de cambio de alumnos y horarios guardados. |
| `0600_avisos_y_auditoria` | Notificaciones dentro de la app, anuncios y registro de todos los cambios. |
| `0700_funciones` | Funciones (RPC) que usa el frontend. |
| `20261225180000_sin_notas` | Quita las notas por periodo y los rangos de promedio. SICHA solo guarda créditos aprobados. |
| `20261225200000_acceso_con_google` | Tabla `accesos`: qué correos UNI pueden entrar con Google y a quién corresponden. Sin registro. Sus datos no van al repositorio. |
| `20261226110000_admin_correo_propio` | La cuenta de administrador puede usar un correo que no es de la UNI. Se agrega a `accesos` a mano, fuera del repositorio. |
| `20261226230000_rol_secretaria` | Agrega el rol `secretary`. Va aparte porque Postgres no deja usar un valor nuevo en la misma transacción. |
| `20261226230100_secretaria` | La secretaría arma los horarios; los docentes ya no usan SICHA. Los horarios se identifican por el nombre del docente, no por su cuenta. |
| `20261226235000_secretaria_de_prueba` | Permite una cuenta de secretaría de prueba con un correo que no es de la UNI. |
| `20261227000000_sondeo_1_directo_a_evaluacion` | Al cerrar el sondeo 1 (a mano o por fecha), el verano pasa directo a «Cursos en evaluación», con el mismo aviso a los alumnos. |
| `20261227010000_avisos_telegram` | Avisos automáticos del verano por Telegram: triggers que los anotan, suscriptores del bot y minutero que los envía. Empieza en modo `prueba`. |
| `20261227020000_avisos_telegram_cierres` | Telegram también avisa el cierre de los sondeos 1 y 2. |
| `20261227030000_avisos_telegram_rapidos` | Etapas a los 30 segundos, cursos a los 3 minutos; el minutero corre cada 10 segundos. |
| `20261227040000_avisos_telegram_10_segundos` | Etapas y fechas a los 10 segundos. |
| `20261227060000_etapa_orden_de_pago` | Agrega la etapa `confirmacion_pago`. Va aparte, como el rol de secretaría. |
| `20261227060100_orden_de_pago` | Confirmación final del verano: seguir o retirarse, datos para la orden de pago (`summer_payment_data`, solo los ven el alumno y el admin), cierre con precio fijo y lista para el Excel. |
| `20261227070000_avisos_telegram_cambios` | Telegram avisa cambios de precio, docente y horario, y el precio definitivo. |
| `20261227080000_sin_rol_docente` | Quita el rol docente y sus cuentas; deja estudiante, secretaría y administrador. |
| `20261227090000_mantenimiento` | Botón de mantenimiento: bloqueo de cambios, cierres por fecha detenidos y avisos de Telegram guardados. |
| `20261227100000_limite_por_creditos` | Verano: límite de 11 créditos en total por alumno en lugar de 2 cursos. |
| `20261227110000_carta_bajo_minimo` | Verano: un curso con carta de sus alumnos no se cierra por quedar bajo el mínimo, y esos alumnos quedan fijos. |
| `20261227120000_firmas_de_la_carta` | Verano: quien elige un curso que ya tiene carta no cuenta hasta que el admin confirma que figura en ella. Al cerrar el sondeo 2 sale quien no figura. |
| `20261227130000_textos_de_la_carta` | Textos: no basta la firma, el alumno envía la carta completa que lo incluye. |
| `20261228020000_docente_fijo_al_cerrar_sondeo_2` | Verano: cerrado el sondeo 2, un curso abierto ya no cambia de docente ni de número de grupos; solo se puede descartar. |
| `20261228010000_saltar_plazo_de_cambio` | Verano: si todos los cursos elegidos se abren, `open_summer_payment_direct` pasa directo a la confirmación final, sin plazo para cambiar y con un solo aviso. |
| `20261228000000_horarios_fijos_al_cerrar_sondeo_2` | Verano: lo compartido ya es el horario definitivo, sin «Enviar horario final». Cerrado el sondeo 2 ya no se devuelve; si falta un curso, se completa solo ese. Avisa qué cursos no tienen horario. |
| `20261228030500_reanudar_con_where` | Corrige «Reanudar»: la API de Supabase carga safeupdate y rechaza todo `UPDATE` o `DELETE` sin `WHERE`, también dentro de funciones. |
| `20261229000000_maximo_dos_cursos` | Verano: máximo 2 cursos por alumno y como mucho 1 del ciclo siguiente; reemplaza el límite de 11 créditos. |
| `20261230000000_adelantar_electivos` | Verano: con «Adelantar cursos» habilitado, el alumno de 5.º ciclo relativo también ve los electivos, que cuentan como su único adelanto. |
| `20261230020000_consentimiento_de_pago` | Verano: el sondeo 2 ya no pide «sí o sí» u «opcional». En la confirmación final el alumno solo envía un formulario de Google (`payment_form_url`) con sus datos y su consentimiento; el admin marca a los confirmados (`set_summer_consents`) y cierra a mano. Se quita `summer_payment_data`: esos datos ya no se guardan en SICHA. |
| `20261231000000_confirmar_o_descartar` | Verano: la confirmación final pasa a dos pasos. El alumno confirma o descarta cada curso una sola vez (`decide_summer_payment`); el admin cierra las decisiones (`close_summer_decisions`), abre el formulario (`open_summer_form`), aprueba cada firma (`approve_summer_signature`, reemplaza a `set_summer_consents`) y cierra. `payment_closes_at` es la fecha límite del paso en curso. |
| `20261231010000_cerrar_sondeos_con_boton` | Verano: los sondeos los cierra solo el admin. `survey_closes_at` y `confirmation_closes_at` son fechas anunciadas y no cierran nada (se quita `close_due_surveys` y su cron). El sondeo 2 no cierra si a un curso que llega a su mínimo le falta docente, horario o precio (`summer_closing_gaps`), con avisos 1 día y 30 minutos antes. `close_summer_round2` cierra y empieza el plazo para cambiar, que ahora es una duración. |
| `20261231020000_aprobar_firmas_juntas` | Verano: `apply_summer_signatures` aprueba (y quita) varias firmas a la vez, según el Excel que devuelve quien genera las órdenes de pago. |
| `20261231030000_confirmacion_cierra_sola` | Verano: «confirmar o descartar» se cierra sola en su fecha (cron `cerrar-confirmacion`, cada minuto). El plazo para cambiar de curso, ya vencido, no se reabre. |
| `20261231040000_revisar_mis_datos` | `student_data_checks`: el alumno confirma sus nombres, apellidos y escuela por separado, o avisa un error que el administrador corrige. |
| `20261231050000_mis_datos_de_orden` | `summer_order_data`: DNI, dirección, celular y banco para la orden de pago. Solo los ven el alumno y el administrador; se borran al terminar el verano. |
| `20261231060000_etapas_sin_retroceso` | Las etapas del verano solo avanzan: un disparador rechaza volver a una anterior. |
| `20261231070000_cierre_por_fecha` | Los sondeos cierran solos en su fecha (`close_due_surveys`, cada minuto) o antes con el botón. El sondeo 2 sigue abierto si falta docente, horario o precio. El plazo para cambiar empieza al cerrar y dura `change_minutes` (12 horas por defecto). |
| `20261231080000_telegram_personal` | «Conectar mi Telegram» con un código de un solo uso, y avisos del administrador a quienes no enviaron el formulario o deben corregirlo (campanita y Telegram). Después hay que desplegar `telegram-negrita`. |
| `20261231090000_una_sola_revision` | El formulario pide solo DNI, dirección, celular, banco y consentimiento. `save_summer_review` guarda juntos los confirmados y el motivo de los demás, según el Excel que devuelve quien genera las órdenes de pago; reemplaza a `apply_summer_signatures`. |
| `20261231100000_fecha_de_mis_datos` | «Mis datos»: el alumno puede confirmar o avisar errores hasta que cierra el formulario de pago (`my_data_deadline`). |
| `20261231110000_cruce_con_borrador_bloquea` | «Armar horarios» en verano: no entra un bloque que choca con un curso del mismo ciclo o con un aula ocupada, aunque el otro horario no se haya compartido. |
| `20261231120000_mapa_de_horarios` | `summer_course_pairs`: cursos abiertos del mismo ciclo o con alumnos en común, para el mapa de horarios de la secretaría. |
| `20261231130000_avisar_fecha_a_secretaria` | La secretaría recibe un aviso al momento cuando se pone, cambia o quita la fecha de cierre del sondeo 2, con los horarios que faltan. |
| `20261231140000_avisar_fin_del_plazo_de_cambio` | Avisa al administrador 30 minutos antes de que termine el plazo para cambiar de curso si falta la fecha para confirmar, y otra vez al terminar. |
| `20261231150000_una_subida_y_correcciones` | Las respuestas de Google se guardan una sola vez, con el enlace del consentimiento; correcciones por alumno, revisión por partes y WhatsApp de contacto. |

## Reglas que hace cumplir la base

- **Mantenimiento:** el admin pausa y reanuda con `start_maintenance` y `end_maintenance`. En la pausa, el trigger
  `a_maintenance_guard` rechaza los cambios de quien no es admin. **Toda tabla nueva que escriban estudiantes o
  secretaría necesita ese trigger.** Para salir a mano: `update maintenance set is_on = false;`

- **Roles:** `student`, `secretary`, `admin`. Solo el admin cambia roles (`set_user_role`) y da
  acceso a la secretaría (`add_secretary`). Un usuario no puede editar su propio rol. `teacher`
  queda solo en cuentas antiguas: ya no se asigna ni puede armar horarios.
- **Horarios:** la secretaría (o el admin) abre el horario de un docente con `open_schedule`,
  con lo que él le mandó fuera de SICHA (`teacher_availability` quedó sin uso). En el ciclo regular lo envía
  como final con `enviar` y el admin puede `devolver`lo. En verano basta compartirlo: el admin puede devolverlo
  hasta que cierra el sondeo 2 y `summer_finalize_schedules` lo toma como final al aplicar la decisión final.
  Si a un docente con horario fijo se le abre otro curso, `complete_summer_schedule` agrega solo ese.
  `publish_schedule` no deja publicar si a un curso abierto le falta su horario final.
- **Sondeo de verano:** máximo 2 cursos por alumno (`max_courses_per_student`) y solo uno del ciclo siguiente a su ciclo relativo, el alumno puede cambiar su elección hasta
  `survey_closes_at`, y solo puede elegir cursos de su plan hasta su ciclo relativo.
  Los prerrequisitos se **declaran** (no hay lista oficial de cursos aprobados): si el
  alumno declara que no aprobó uno, no puede elegir el curso.
- **Demanda:** `v_summer_demand` muestra si cada curso tiene demanda `insuficiente`,
  `minimo_alcanzado` o `superior_al_minimo`. Cuando un curso alcanza el mínimo, los
  interesados reciben un aviso.
- **Solicitudes de cambio:** son individuales. Las que piden exactamente lo mismo se
  agrupan. En `v_change_demand`, `rank = 1` es la más pedida (la sugerida) y
  `has_competitors` indica que hay otras propuestas para la misma sección.
- **Cruces:** `slot_conflicts()` y `check_proposal()` avisan si un aula o un docente ya
  está ocupado a esa hora. Una propuesta con aula ocupada no se puede enviar.
- **Trazabilidad:** `audit_log` guarda quién cambió qué y cuándo. Cada publicación de
  horario queda como versión en `schedule_versions`.

## Datos iniciales (`seed/`)

Después de las migraciones se ejecutan, en orden:

| Archivo | Contenido |
|---|---|
| `01_catalogo.sql` | Escuelas, 153 cursos, planes EPIES y EPIEC (167 filas), 136 prerrequisitos y rangos de ciclo relativo. |
| `02_horarios_2026_2.sql` | Horario del ciclo 2026-2: 221 secciones y 500 bloques. |

El 16 de diciembre se añadió FEP91 al plan de Economía (9.º ciclo, prerrequisito FEP81): el
catálogo tiene ahora 168 filas de plan y 137 prerrequisitos.

El 29 de diciembre se corrigieron tres cursos de Económica con el avance curricular oficial (plan
2018-II): FEE61 pide FCB53 y FEE42, BRN01 no pide nada y FEF31 pide FSE22. Quedan 136 prerrequisitos.

Todo se copió de la base anterior y se verificó con una suma de control (md5) contra el
original. Por el camino se limpiaron los datos: se quitaron los cursos de prueba
(MAT101, FIS101…), el ciclo se toma del plan (no de `courses.cycle`) y "Sin Aula" queda
sin aula asignada.

Los créditos de los 926 alumnos (Excel) **no** están en el repositorio porque son datos
personales. Se cargan directamente en la base.

El 26 de diciembre se confirmó que el horario copiado como 2026-1 era el del 2026-2. Se
renombró y se corrigió con la carga oficial de la FIEECS (códigos FEI81, FEI91, FEP91 y
FEP71-L, secciones FST51-B y BRN01-B, y dos aulas).

Nota: el horario 2026-2 tiene 7 cruces de aula, todos de secciones que comparten la
misma clase. Por eso los cruces se **avisan** (`slot_conflicts`) en lugar de
prohibirse con una restricción.

## Pendiente en el frontend

El frontend actual todavía llama a las funciones y vistas antiguas. Hay que adaptarlo
a los nombres nuevos (`submit_summer_survey(periodo, créditos, cursos)`,
`v_summer_demand`, `v_schedule`, `transition_proposal` con acciones en español, etc.)
y enviar `school_code` en lugar de `role` al registrarse.

## Estado del proyecto nuevo (10 dic 2026)

- Proyecto Supabase `shutwpgjgbbdihxzydpl` (SICHA, sa-east-1): las 8 migraciones aplicadas y
  los datos cargados (153 cursos, 167 cursos de plan, 136 prerrequisitos, 22 rangos de ciclo,
  31 aulas, 218 secciones, 495 bloques del 2026-1 y créditos de 926 alumnos). Cada tabla se
  comparó con una suma de control contra la carga local.
- Asesor de seguridad: quedan dos avisos esperados. Las funciones `security definer` las puede
  llamar cualquier usuario con sesión porque cada una revisa el rol por dentro; y
  `timerange`/`timemultirange` son constructores automáticos del tipo (no se pueden modificar).
- Primer administrador: en el SQL Editor, agrega tu correo y entra con Google:
  `insert into public.accesos (email, role, full_name) values ('<tu correo>', 'admin', '<tu nombre>');`
  Desde ahí los demás roles se asignan con `set_user_role` (panel de admin).
