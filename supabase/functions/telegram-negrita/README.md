# Negrita en Telegram

Bot gratuito de SICHA: **@SichaNegritaBot** (https://t.me/SichaNegritaBot). Corre como una **Edge Function de Supabase** (plan gratis:
500 000 ejecuciones al mes) y no usa ninguna API de IA de pago.

## Comandos

| Comando | Qué responde |
|---|---|
| `/start` | Saludo de Negrita y menú con botones |
| `/verano` | Demanda del verano activo (total, mínimo, sí o sí, opcional y precio estimado), con filtro por escuela. Tras la decisión final, solo los cursos que se abren |
| `/precios` | Precio estimado de los cursos abiertos, igual que en la web. Se presenta como estimado de SICHA, no como monto oficial |
| `/cierre` | Según la etapa: cierre del sondeo 1, del sondeo 2 o del plazo para cambiar de curso |
| `/avisos` | Etapa del periodo activo, qué hacer en ella, fecha límite y últimos 5 anuncios para todo público (fijados primero, sin vencidos) |
| `/ayuda` | Preguntas frecuentes por tema con botones; cada respuesta ofrece el Gem del tema |
| `/web` | Enlace a https://sicha-dkv.pages.dev |

Lo puede usar cualquier persona. Solo muestra datos públicos: conteos de demanda,
fechas y anuncios con `audience_role` vacío. Nunca datos de alumnos.
Si no hay un periodo de verano activo, lo dice y no muestra demanda antigua.

## Archivos

- `index.ts`: recibe los avisos de Telegram, comprueba el secreto y responde.
- `bot.ts`: comandos, consultas y menús.
- `faq.ts`: preguntas frecuentes por tema (sondeo, cursos de verano, matrícula, exámenes,
  constancias, horas extracurriculares, semilleros, asociaciones), escritas desde los Gems
  y la normativa vigente a diciembre de 2026. Sin nombres de documentos ni
  artículos. Cada tema tiene un botón al Gem para casos particulares.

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
