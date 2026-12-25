#!/usr/bin/env python3
"""Crea las cuentas de SICHA y envía a cada persona su contraseña temporal.

Sin --enviar solo simula: revisa la lista y muestra qué haría. Ver README.md.
Solo usa la biblioteca estándar de Python 3.9 o superior.
"""
import argparse
import csv
import json
import os
import re
import secrets
import smtplib
import ssl
import sys
import time
import urllib.error
import urllib.request
from email.message import EmailMessage
from pathlib import Path

DOMINIO = "@uni.pe"
ESCUELAS = {"EPIES", "EPIEC"}
CODIGO = re.compile(r"[0-9]{8}[A-Z]")
CORREO = re.compile(r"[a-z0-9._%+-]+@uni\.pe")
# Sin 0/o, 1/l/i: la contraseña se copia a mano desde el celular
LETRAS, DIGITOS = "abcdefghjkmnpqrstuvwxyz", "23456789"
WEB = "https://sicha-dkv.pages.dev"


def generar_clave():
    """10 caracteres al azar en dos grupos, con al menos una letra y un número."""
    while True:
        c = "".join(secrets.choice(LETRAS + DIGITOS) for _ in range(10))
        if any(x in LETRAS for x in c) and any(x in DIGITOS for x in c):
            return f"{c[:5]}-{c[5:]}"


def leer_lista(ruta):
    """Devuelve (personas válidas, problemas). Columnas: correo, nombre, codigo, escuela."""
    personas, problemas, correos, codigos = [], [], set(), set()
    with open(ruta, encoding="utf-8-sig", newline="") as f:
        muestra = f.read(4096)
        f.seek(0)
        lector = csv.DictReader(f, delimiter=";" if muestra.count(";") > muestra.count(",") else ",")
        faltan = {"correo", "nombre", "codigo", "escuela"} - set(lector.fieldnames or [])
        if faltan:
            sys.exit(f"A la lista le faltan columnas: {', '.join(sorted(faltan))}")
        for n, fila in enumerate(lector, start=2):
            correo = (fila["correo"] or "").strip().lower()
            nombre = " ".join((fila["nombre"] or "").split())
            codigo = (fila["codigo"] or "").strip().upper()
            escuela = (fila["escuela"] or "").strip().upper()
            motivo = None
            if not CORREO.fullmatch(correo):
                motivo = f"el correo no es {DOMINIO}"
            elif not nombre:
                motivo = "falta el nombre"
            elif not CODIGO.fullmatch(codigo):
                motivo = "el código no tiene 8 números y una letra"
            elif escuela not in ESCUELAS:
                motivo = f"la escuela debe ser {' o '.join(sorted(ESCUELAS))}"
            elif correo in correos:
                motivo = "correo repetido"
            elif codigo in codigos:
                motivo = "código repetido"
            if motivo:
                problemas.append((n, correo or "(sin correo)", motivo))
                continue
            correos.add(correo)
            codigos.add(codigo)
            personas.append({"correo": correo, "nombre": nombre, "codigo": codigo, "escuela": escuela})
    return personas, problemas


class Supabase:
    """Lo mínimo de la API de administración de cuentas."""

    def __init__(self, url, clave):
        self.base, self.clave = url.rstrip("/") + "/auth/v1/admin/users", clave

    def _pedir(self, metodo, ruta, cuerpo):
        pedido = urllib.request.Request(
            self.base + ruta, method=metodo, data=json.dumps(cuerpo).encode(),
            headers={"apikey": self.clave, "Authorization": f"Bearer {self.clave}",
                     "Content-Type": "application/json"})
        with urllib.request.urlopen(pedido, timeout=30) as r:
            return json.load(r)

    def crear(self, p, clave):
        # email_confirm: no se envía ningún correo de verificación
        return self._pedir("POST", "", {
            "email": p["correo"], "password": clave, "email_confirm": True,
            "user_metadata": {"full_name": p["nombre"], "code": p["codigo"],
                              "school_code": p["escuela"], "clave_temporal": True}})["id"]

    def cambiar_clave(self, usuario_id, clave):
        self._pedir("PUT", f"/{usuario_id}", {
            "password": clave, "user_metadata": {"clave_temporal": True}})


def armar_correo(remitente, p, clave):
    m = EmailMessage()
    m["Subject"] = "Tu acceso a SICHA"
    m["From"] = f"SICHA FIEECS <{remitente}>"
    m["To"] = p["correo"]
    m.set_content(
        f"Hola, {p['nombre']}:\n\n"
        f"Ya tienes una cuenta en SICHA.\n\n"
        f"Página: {WEB}\n"
        f"Correo: {p['correo']}\n"
        f"Contraseña temporal: {clave}\n\n"
        "Al entrar por primera vez te pediremos cambiarla por una tuya.\n"
        "No compartas este correo.\n")
    return m


class Estado:
    """Recuerda a quién ya se le creó la cuenta y se le envió. Nunca guarda contraseñas."""

    def __init__(self, ruta):
        self.ruta = Path(ruta)
        self.datos = json.loads(self.ruta.read_text("utf-8")) if self.ruta.exists() else {}

    def guardar(self, correo, **cambios):
        self.datos.setdefault(correo, {}).update(cambios)
        temporal = self.ruta.with_suffix(".tmp")
        temporal.write_text(json.dumps(self.datos, indent=1), "utf-8")
        temporal.replace(self.ruta)

    def enviado(self, correo):
        return bool(self.datos.get(correo, {}).get("enviado"))


def procesar(personas, estado, supabase, smtp, remitente, pausa):
    """Una persona a la vez: primero la cuenta, luego el correo. Se detiene al primer error de envío."""
    hechos = 0
    for p in personas:
        clave = generar_clave()
        usuario_id = estado.datos.get(p["correo"], {}).get("id")
        try:
            if usuario_id:  # la cuenta existe, pero su correo no salió: contraseña nueva
                supabase.cambiar_clave(usuario_id, clave)
            else:
                usuario_id = supabase.crear(p, clave)
                estado.guardar(p["correo"], id=usuario_id, enviado=None)
        except urllib.error.HTTPError as e:
            detalle = e.read().decode(errors="replace")[:200]
            if e.code == 422:  # esta persona falla (p. ej. ya tenía cuenta); las demás siguen
                print(f"  SE SALTÓ {p['correo']}: {detalle}")
                continue
            sys.exit(f"Supabase rechazó el pedido ({e.code}): {detalle}")
        try:
            smtp.send_message(armar_correo(remitente, p, clave))
        except (smtplib.SMTPException, OSError) as e:
            print(f"  No salió el correo de {p['correo']}: {e}")
            print("Me detengo. Vuelve a ejecutar el mismo comando mañana: seguirá desde aquí.")
            break
        estado.guardar(p["correo"], enviado=time.strftime("%Y-%m-%d %H:%M"))
        hechos += 1
        print(f"  Enviado a {p['correo']}")
        time.sleep(pausa)
    return hechos


def variable(nombre):
    valor = os.environ.get(nombre)
    if not valor:
        sys.exit(f"Falta la variable {nombre}. Mira el README.")
    return valor


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("lista", help="CSV con correo, nombre, codigo, escuela")
    a.add_argument("--enviar", action="store_true", help="crea las cuentas y envía los correos de verdad")
    a.add_argument("--limite", type=int, default=450, help="correos por ejecución (Gmail permite 500 al día)")
    a.add_argument("--reenviar", metavar="CORREO", help="contraseña nueva para una sola persona ya creada")
    a.add_argument("--pausa", type=float, default=2, help="segundos entre correos")
    a.add_argument("--estado", default=str(Path(__file__).with_name("estado.json")))
    args = a.parse_args()

    personas, problemas = leer_lista(args.lista)
    estado = Estado(args.estado)
    if args.reenviar:
        correo = args.reenviar.strip().lower()
        pendientes = [p for p in personas if p["correo"] == correo and correo in estado.datos]
        if not pendientes:
            sys.exit("Esa persona no está en la lista o todavía no tiene cuenta.")
    else:
        pendientes = [p for p in personas if not estado.enviado(p["correo"])]
    ahora = pendientes[:args.limite]

    print(f"Válidos: {len(personas)} · Con problemas: {len(problemas)} · "
          f"Pendientes: {len(pendientes)} · En esta ejecución: {len(ahora)}")
    for n, correo, motivo in problemas:
        print(f"  Fila {n}, {correo}: {motivo}")
    if not args.enviar:
        print("Simulación: no se creó ninguna cuenta ni se envió ningún correo.")
        return
    if not ahora:
        return

    supabase = Supabase(variable("SUPABASE_URL"), variable("SUPABASE_SECRET_KEY"))
    remitente = variable("GMAIL_USUARIO")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ssl.create_default_context(), timeout=30) as smtp:
        smtp.login(remitente, variable("GMAIL_CLAVE_APLICACION"))
        hechos = procesar(ahora, estado, supabase, smtp, remitente, args.pausa)
    print(f"Enviados ahora: {hechos}. Quedan: {len(pendientes) - hechos}.")


if __name__ == "__main__":
    main()
