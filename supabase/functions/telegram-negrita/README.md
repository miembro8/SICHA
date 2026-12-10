# Negrita en Telegram

Bot gratuito de SICHA: **@SichaNegritaBot** (https://t.me/SichaNegritaBot). Corre como una **Edge Function de Supabase** (plan gratis:
500 000 ejecuciones al mes) y no usa ninguna API de IA de pago.

## Comandos

| Comando | Qué responde |
|---|---|
| `/start` | Saludo de Negrita y menú con botones |
| `/verano` | Cursos del sondeo de verano activo con interesados / mínimo |
| `/cierre` | Fecha y hora (Lima) de cierre del sondeo y cuánto falta |
| `/avisos` | Últimos 5 anuncios para todo público (fijados primero, sin vencidos) |
| `/ayuda` | Preguntas frecuentes por tema con botones; cada respuesta ofrece el Gem del tema |
| `/web` | Enlace a https://sicha-dkv.pages.dev |

Lo puede usar cualquier persona. Solo muestra datos públicos: conteos de demanda,
fechas y anuncios con `audience_role` vacío. Nunca datos de alumnos.

## Archivos

- `index.ts`: recibe los avisos de Telegram, comprueba el secreto y responde.
- `bot.ts`: comandos, consultas y menús.
- `faq.ts`: preguntas frecuentes por tema (sondeo, matrícula, horas extracurriculares,
  semilleros, asociaciones), escritas desde los Gems. Sin nombres de documentos ni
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
