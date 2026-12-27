# Negrita en Telegram

Bot gratuito de SICHA: **@SichaNegritaBot** (https://t.me/SichaNegritaBot). Corre como una **Edge Function de Supabase** (plan gratis:
500 000 ejecuciones al mes) y no usa ninguna API de IA de pago.

## Comandos

| Comando | Qué responde |
|---|---|
| `/start` | Saludo de Negrita y menú con botones |
| `/verano` | Demanda del verano activo (total, mínimo, sí o sí, opcional y precio estimado), con filtro por escuela. Tras la decisión final, solo los cursos que se abren |
| `/precios` | Precio estimado de los cursos abiertos, igual que en la web. Se presenta como estimado de SICHA, no como monto oficial |
| `/cierre` | Según la etapa: cierre del sondeo 1, del sondeo 2, del plazo para cambiar de curso o de la confirmación final |
| `/avisos` | Etapa del periodo activo, qué hacer en ella, fecha límite y últimos 5 anuncios para todo público (fijados primero, sin vencidos) |
| `/ayuda` | Preguntas frecuentes por tema con botones; cada respuesta ofrece el Gem del tema |
| `/web` | Enlace a https://sicha-dkv.pages.dev |
| `/silenciar`, `/activar` | Dejar de recibir avisos automáticos, o volver a recibirlos |

Lo puede usar cualquier persona. Solo muestra datos públicos: conteos de demanda,
fechas y anuncios con `audience_role` vacío. Nunca datos de alumnos.
Si no hay un periodo de verano activo, lo dice y no muestra demanda antigua.

## Archivos

- `index.ts`: recibe los avisos de Telegram, comprueba el secreto y responde.
- `bot.ts`: comandos, consultas y menús.
- `avisos.ts`: escribe y envía los avisos automáticos.
- `faq.ts`: preguntas frecuentes por tema (sondeo, cursos de verano, matrícula, exámenes,
  constancias, horas extracurriculares, semilleros, asociaciones), escritas desde los Gems
  y la normativa vigente a diciembre de 2026. Sin nombres de documentos ni
  artículos. Cada tema tiene un botón al Gem para casos particulares.

## Avisos automáticos (solo verano)

Quien le escribe al bot en privado queda suscrito (`telegram_suscriptores`, solo el número de chat).
Telegram no deja escribirle a alguien que nunca abrió el bot.

| Aviso | Cuándo sale |
|---|---|
| Etapa | Se abre o cierra el sondeo 1 o el 2, sale la decisión final, se abre la confirmación final o sale el horario guía (10 segundos después) |
| Fecha | Se fija o cambia la fecha límite de la etapa actual (10 segundos después) |
| Cursos | Se abre un curso; si se abren varios seguidos sale un solo mensaje, 3 minutos después del último |
| Recordatorio | Falta un día para que cierre un sondeo |
| Precio | El admin cambia el costo de la hora, las horas por semana o los grupos (1 minuto después del último cambio) |
| Docente | Cambia el docente de un curso ya abierto (1 minuto después) |
| Horario | La secretaría comparte o cambia un horario (1 minuto después) |
| Precio definitivo | Cierra la confirmación final; también dice qué cursos se cerraron (10 segundos después) |
| Mantenimiento | El admin pone SICHA en mantenimiento o la reanuda (al momento, a todos los suscritos) |

Durante el mantenimiento los demás avisos se guardan (`enviar_desde` en el año 9999) y no salen recordatorios. Al reanudar,
el admin decide si los guardados se envían.

Los votos y retiros no avisan, aunque muevan el precio por alumno. `telegram_cursos` guarda lo último que se
avisó de cada curso: si algo cambia y vuelve a quedar igual, no sale nada.

El texto se arma al enviar: lo que se corrija durante la espera sale corregido, o no sale.
Entre las 22:00 y las 7:00 llegan sin sonido.

`telegram_config.modo` decide quién los recibe: `prueba` (solo chats de prueba), `todos` o `apagado`.
Un chat pasa a ser de prueba al abrir `https://t.me/SichaNegritaBot?start=prueba_<codigo_prueba>`.

    update telegram_config set modo = 'todos';

Para actualizar la lista de comandos de Telegram sin el enlace de activación:

    select net.http_post(url := url, body := '{"comandos":true}',
      headers := jsonb_build_object('Content-Type','application/json','x-sicha-token',token)) from telegram_config;

## Puesta en marcha (una sola vez)

1. **Crear el bot.** En Telegram abre `@BotFather`, escribe `/newbot`, ponle de
   nombre `Negrita SICHA` y un usuario que termine en `bot`. BotFather te da un
   **token**. No lo pegues en chats ni en el repositorio.
2. **Guardar los secretos.** Supabase → proyecto SICHA → Edge Functions → Secrets:
   - `TELEGRAM_BOT_TOKEN` = el token de BotFather
   - `TELEGRAM_WEBHOOK_SECRET` = un texto al azar de 20 a 60 letras y números
3. **Desplegar** la función `telegram-negrita` con **verify_jwt desactivado**
   (Telegram no envía sesión de Supabase; la protege `TELEGRAM_WEBHOOK_SECRET`):
   `supabase functions deploy telegram-negrita --no-verify-jwt`
4. **Activar.** Abre en el navegador:
   `https://shutwpgjgbbdihxzydpl.supabase.co/functions/v1/telegram-negrita?setup=<TELEGRAM_WEBHOOK_SECRET>`
   Debe decir "¡Listo!". Eso registra el webhook y el menú de comandos.
5. Escríbele `/start` al bot.

Si el token se filtra: en BotFather usa `/revoke`, guarda el nuevo token en
Secrets y repite el paso 4.
