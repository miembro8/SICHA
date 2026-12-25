# Cuentas generadas

`cuentas.py` crea las cuentas desde una lista y envía a cada persona su contraseña temporal.
Al entrar por primera vez, SICHA le pide cambiarla.

La lista es el Excel de la facultad (columnas `APELLIDOS DEL ESTUDIANTE`, `NOMBRE DEL ESTUDIANTE`,
`CODIGO`, `CORREO_UNI`) o un CSV con esas columnas. Para leer Excel: `pip install openpyxl`.
La escuela sale de los créditos cargados en SICHA; quien no esté ahí se informa y no se crea.

Con la lista de un ciclo nuevo se ejecuta igual: quien ya recibió su contraseña no se toca.
Para eso hay que conservar `estado.json`. Las listas y ese archivo no se suben al repositorio.

    # Simular: revisa la lista, no crea ni envía nada
    python cuentas.py lista.xlsx

    # De verdad: hasta 470 por ejecución. Repetir al día siguiente para continuar
    python cuentas.py lista.xlsx --enviar

    # Docentes: columnas docente (su nombre tal como está en SICHA) y correo
    python cuentas.py docentes.csv --docentes --enviar

    # Alguien olvidó su contraseña
    python cuentas.py lista.xlsx --reenviar alguien@uni.pe --enviar

Con `--enviar` hacen falta estas variables de entorno, que nunca se escriben en un archivo del repositorio:

- `SUPABASE_URL` y `SUPABASE_SECRET_KEY` (clave secreta del proyecto: da acceso total a la base).
- `GMAIL_USUARIO` y `GMAIL_CLAVE_APLICACION` (contraseña de aplicación; exige verificación en 2 pasos).

Las contraseñas no se guardan. Si un correo no sale, la siguiente ejecución genera otra.

Las cuentas de alumnos aceptan `@uni.pe`; las de docentes, `@uni.edu.pe` o `@uni.pe`. La cuenta de un
docente queda con rol docente y vinculada a su nombre. Si ese nombre ya tiene otra cuenta (las de
prueba, por ejemplo), se informa y no se cambia.

## Antes de usarlo de verdad

Aplicar la migración `20261225200000_cuentas_docentes`. En Supabase, Authentication: desactivar «Allow new users to sign up» (quitar la página de registro no
basta, porque la API seguiría aceptándolo) y activar «Require current password when changing password».
