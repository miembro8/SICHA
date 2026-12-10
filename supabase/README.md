# Base de datos de SICHA (Supabase / PostgreSQL)

Todo el esquema vive aquí, versionado. Para crear la base desde cero se aplican
las migraciones en orden (`supabase db push` o el conector de Supabase).

| Migración | Qué contiene |
|---|---|
| `0100_base_usuarios` | Roles, escuelas, departamentos y perfiles. Registro solo con correo @uni.pe y siempre como estudiante. |
| `0200_plan_de_estudios` | Catálogo de cursos, planes EPIES y EPIEC, prerrequisitos por plan y rangos de ciclo relativo. |
| `0300_periodos_y_alumnos` | Periodos con hora de cierre del sondeo, créditos del Excel, notas por periodo (para turnos), deudas y banco de exámenes. |
| `0400_ciclo_verano` | Sondeo (máx. 2 cursos), mínimo configurable por curso, 40 por sección, demanda en tiempo real. |
| `0500_ciclo_regular_horarios` | Aulas, secciones, bloques de horario (histórico y vigente), versiones publicadas, propuestas del docente, solicitudes de cambio de alumnos y horarios guardados. |
| `0600_avisos_y_auditoria` | Notificaciones dentro de la app, anuncios y registro de todos los cambios. |
| `0700_funciones` | Funciones (RPC) que usa el frontend. |

## Reglas que hace cumplir la base

- **Roles:** `student`, `teacher`, `dept_head`, `director`, `dean`, `admin`. Solo el admin
  cambia roles (`set_user_role`). Un usuario no puede editar su propio rol.
- **Aprobación de propuestas de horario:** docente → jefe de departamento → director de
  escuela → decano. El admin puede actuar en cualquier etapa. Acciones: `enviar`,
  `aprobar`, `devolver` (vuelve a borrador) y `rechazar`.
- **Sondeo de verano:** máximo 2 cursos, el alumno puede cambiar su elección hasta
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

## Copiar los datos de la base anterior

`seed/transformar_desde_legacy.sql` pasa los datos del proyecto anterior al esquema nuevo
y los limpia por el camino: quita los cursos de prueba, toma el ciclo desde el plan,
convierte los horarios de texto en secciones y bloques y descarta el orden de mérito.
Los datos personales (créditos, perfiles) se copian directamente entre proyectos y
**no** se guardan en este repositorio.

## Pendiente en el frontend

El frontend actual todavía llama a las funciones y vistas antiguas. Hay que adaptarlo
a los nombres nuevos (`submit_summer_survey(periodo, créditos, cursos)`,
`v_summer_demand`, `v_schedule`, `transition_proposal` con acciones en español, etc.)
y enviar `school_code` en lugar de `role` al registrarse.
