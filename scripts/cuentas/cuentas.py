#!/usr/bin/env python3
"""Crea las cuentas de SICHA y envía a cada persona su contraseña temporal.

Se puede repetir con una lista nueva: quien ya recibió su contraseña no se toca.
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

CODIGO = re.compile(r"[0-9]{8}[A-Z]")
CORREO = re.compile(r"[a-z0-9._%+-]+@uni\.pe")                  # alumnos
CORREO_DOCENTE = re.compile(r"[a-z0-9._%+-]+@uni\.(edu\.)?pe")   # docentes: @uni.edu.pe o @uni.pe
# Sin 0/o, 1/l/i: la contraseña se copia a mano desde el celular
LETRAS, DIGITOS = "abcdefghjkmnpqrstuvwxyz", "23456789"
WEB = "https://sicha-dkv.pages.dev"


def generar_clave():
    """10 caracteres al azar en dos grupos, con al menos una letra y un número."""
    while True:
        c = "".join(secrets.choice(LETRAS + DIGITOS) for _ in range(10))
        if any(x in LETRAS for x in c) and any(x in DIGITOS for x in c):
            return f"{c[:5]}-{c[5:]}"


def leer_filas(ruta):
    """Filas de un .xlsx (primera hoja) o de un .csv, como diccionarios con los encabezados en minúscula."""
    if Path(ruta).suffix.lower() == ".xlsx":
        try:
            from openpyxl import load_workbook
        except ImportError:
            sys.exit("Para leer Excel instala openpyxl: pip install openpyxl")
        filas = list(load_workbook(ruta, read_only=True, data_only=True).active.iter_rows(values_only=True))
    else:
        with open(ruta, encoding="utf-8-sig", newline="") as f:
            muestra = f.read(4096)
            f.seek(0)
            filas = list(csv.reader(f, delimiter=";" if muestra.count(";") > muestra.count(",") else ","))
    encabezados = [str(c or "").strip().lower() for c in filas[0]] if filas else []
    return encabezados, [dict(zip(encabezados, ("" if c is None else str(c) for c in f))) for f in filas[1:]]


def leer_lista(ruta, docentes=False):
    """Devuelve (personas válidas, problemas). Reconoce las columnas de la lista de la facultad.

    La de docentes solo necesita «docente» (su nombre tal como está en SICHA) y «correo»."""
    encabezados, filas = leer_filas(ruta)

    def columna(*nombres, obligatoria=True):
        for n in nombres:
            if n in encabezados:
                return n
        if obligatoria:
            sys.exit(f"A la lista le falta la columna «{nombres[0]}»")
        return None

    c_correo = columna("correo_uni", "correo")
    c_codigo = None if docentes else columna("codigo", "código")
    c_nombre = columna("docente") if docentes else columna("nombre del estudiante", "nombre")
    c_apellidos = columna("apellidos del estudiante", "apellidos", obligatoria=False)

    personas, problemas, correos, codigos = [], [], set(), set()
    for n, fila in enumerate(filas, start=2):
        if not any(v.strip() for v in fila.values()):
            continue
        correo = fila[c_correo].strip().lower()
        nombre = " ".join(f"{fila[c_nombre]} {fila[c_apellidos] if c_apellidos else ''}".split())
        codigo = fila[c_codigo].strip().upper() if c_codigo else None
        motivo = None
        if not (CORREO_DOCENTE if docentes else CORREO).fullmatch(correo):
            motivo = "no tiene correo UNI"
        elif not nombre:
            motivo = "falta el nombre"
        elif not docentes and not CODIGO.fullmatch(codigo):
            motivo = "el código no tiene 8 números y una letra"
        elif correo in correos:
            motivo = "correo repetido"
        elif codigo and codigo in codigos:
            motivo = "código repetido"
        if motivo:
            problemas.append((n, correo or "(sin correo)", motivo))
            continue
        correos.add(correo)
        codigos.add(codigo)
        personas.append({"correo": correo, "nombre": nombre, "codigo": codigo})
    return personas, problemas


class Supabase:
    """Lo mínimo de la API de administración de cuentas."""

    def __init__(self, url, clave):
        self.url, self.clave = url.rstrip("/"), clave

    def _pedir(self, metodo, ruta, cuerpo=None):
        pedido = urllib.request.Request(
            self.url + ruta, method=metodo, data=None if cuerpo is None else json.dumps(cuerpo).encode(),
            headers={"apikey": self.clave, "Authorization": f"Bearer {self.clave}",
                     "Content-Type": "application/json"})
        with urllib.request.urlopen(pedido, timeout=30) as r:
            texto = r.read()
            return json.loads(texto) if texto else None

    def escuelas(self):
        """Escuela de cada código, según los créditos ya cargados en SICHA."""
        todas, desde = {}, 0
        while True:
            filas = self._pedir("GET", "/rest/v1/student_records?select=student_code,schools(code)"
                                       f"&order=student_code&limit=1000&offset={desde}")
            todas.update((f["student_code"], f["schools"]["code"]) for f in filas)
            if len(filas) < 1000:
                return todas
            desde += 1000

    def docentes(self):
        """Cuenta vinculada (o None) de cada docente registrado en SICHA."""
        return {f["full_name"]: f["profile_id"]
                for f in self._pedir("GET", "/rest/v1/docentes?select=full_name,profile_id&limit=1000")}

    def activar_docente(self, nombre, usuario_id):
        self._pedir("POST", "/rest/v1/rpc/activate_docente_account",
                    {"p_docente": nombre, "p_profile_id": usuario_id})

    def crear(self, p, clave):
        # email_confirm: no se envía ningún correo de verificación
        return self._pedir("POST", "/auth/v1/admin/users", {
            "email": p["correo"], "password": clave, "email_confirm": True,
            "user_metadata": {"full_name": p["nombre"], "code": p["codigo"],
                              "school_code": p.get("escuela"), "clave_temporal": True}})["id"]

    def cambiar_clave(self, usuario_id, clave):
        self._pedir("PUT", f"/auth/v1/admin/users/{usuario_id}", {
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


def revisar_escuelas(supabase, personas, problemas):
    escuelas = supabase.escuelas()
    for p in personas:
        p["escuela"] = escuelas.get(p["codigo"])
        if not p["escuela"]:
            problemas.append(("-", p["correo"], f"{p['codigo']} no está en los créditos: falta su escuela"))
    return [p for p in personas if p["escuela"]]


def revisar_docentes(supabase, personas, problemas, estado):
    vinculos, listos = supabase.docentes(), []
    for p in personas:
        cuenta = vinculos.get(p["nombre"])
        if p["nombre"] not in vinculos:
            problemas.append(("-", p["correo"], f"«{p['nombre']}» no está en los docentes de SICHA"))
        elif cuenta and cuenta != estado.datos.get(p["correo"], {}).get("id"):
            problemas.append(("-", p["correo"], f"«{p['nombre']}» ya tiene otra cuenta vinculada"))
        else:
            listos.append(p)
    return listos


def procesar(personas, estado, supabase, smtp, remitente, pausa, docentes=False):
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
            if docentes:
                supabase.activar_docente(p["nombre"], usuario_id)
        except urllib.error.HTTPError as e:
            detalle = e.read().decode(errors="replace")[:200]
            # Esta persona falla (ya tenía cuenta, o su código está en otra cuenta); las demás siguen
            if e.code == 422 or "Database error" in detalle:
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
    a.add_argument("lista", help="Excel o CSV de la facultad")
    a.add_argument("--docentes", action="store_true", help="la lista es de docentes: columnas docente y correo")
    a.add_argument("--enviar", action="store_true", help="crea las cuentas y envía los correos de verdad")
    a.add_argument("--limite", type=int, default=470, help="correos por ejecución (Gmail permite 500 al día)")
    a.add_argument("--reenviar", metavar="CORREO", help="contraseña nueva para una sola persona ya creada")
    a.add_argument("--pausa", type=float, default=2, help="segundos entre correos")
    a.add_argument("--estado", default=str(Path(__file__).with_name("estado.json")))
    args = a.parse_args()

    personas, problemas = leer_lista(args.lista, args.docentes)
    estado = Estado(args.estado)
    if args.reenviar:
        correo = args.reenviar.strip().lower()
        pendientes = [p for p in personas if p["correo"] == correo and correo in estado.datos]
        if not pendientes:
            sys.exit("Esa persona no está en la lista o todavía no tiene cuenta.")
    else:
        pendientes = [p for p in personas if not estado.enviado(p["correo"])]

    supabase = None
    if args.enviar or os.environ.get("SUPABASE_SECRET_KEY"):
        supabase = Supabase(variable("SUPABASE_URL"), variable("SUPABASE_SECRET_KEY"))
        if args.docentes:
            pendientes = revisar_docentes(supabase, pendientes, problemas, estado)
        else:
            pendientes = revisar_escuelas(supabase, pendientes, problemas)
    else:
        print("Sin SUPABASE_SECRET_KEY: no se comparó la lista con SICHA.")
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
    remitente = variable("GMAIL_USUARIO")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ssl.create_default_context(), timeout=30) as smtp:
        smtp.login(remitente, variable("GMAIL_CLAVE_APLICACION"))
        hechos = procesar(ahora, estado, supabase, smtp, remitente, args.pausa, args.docentes)
    print(f"Enviados ahora: {hechos}. Quedan: {len(pendientes) - hechos}.")


if __name__ == "__main__":
    main()
