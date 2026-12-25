# Cuentas generadas

`cuentas.py` crea las cuentas desde una lista y envía a cada persona su contraseña temporal.
Al entrar por primera vez, SICHA le pide cambiarla.

La lista es un CSV con las columnas `correo,nombre,codigo,escuela` (escuela: `EPIES` o `EPIEC`).
Las listas (`*.csv`) y el avance (`estado.json`) no se suben al repositorio.

    # Simular: revisa la lista, no crea ni envía nada
    python cuentas.py alumnos.csv

    # De verdad: hasta 450 por ejecución. Repetir al día siguiente para continuar
    python cuentas.py alumnos.csv --enviar

    # Alguien olvidó su contraseña
    python cuentas.py alumnos.csv --reenviar alguien@uni.pe --enviar

Con `--enviar` hacen falta estas variables de entorno, que nunca se escriben en un archivo del repositorio:

- `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (clave secreta del proyecto: da acceso total a la base).
- `GMAIL_USUARIO` y `GMAIL_CLAVE_APLICACION` (contraseña de aplicación; exige verificación en 2 pasos).

Las contraseñas no se guardan. Si un correo no sale, la siguiente ejecución genera otra.

Todas las cuentas nacen como estudiante; el rol de docente se asigna en «Usuarios y roles».

## Antes de usarlo de verdad

En Supabase, Authentication: desactivar «Allow new users to sign up» (quitar la página de registro no
basta, porque la API seguiría aceptándolo) y activar «Require current password when changing password».
