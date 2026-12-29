# Convierte Personas.xls (exportado de Contífico) a la plantilla «personas» de la Carga de datos de Al Horno.
# Datos personales reales: la salida queda en la carpeta de trabajo (permisos 600), nunca en Git ni en la demo.
# El informe impreso solo contiene cifras.
import sys, os, csv, re, xlrd
from collections import Counter

ent, sal = sys.argv[1], sys.argv[2]
h = xlrd.open_workbook(ent).sheet_by_index(0)
enc = [str(v).strip() for v in h.row_values(3)]
filas = []
for r in range(4, h.nrows):
    v = h.row_values(r)
    if any(str(x).strip() for x in v):
        filas.append({enc[i]: (str(v[i]).strip() if not isinstance(v[i], float) else (str(int(v[i])) if v[i] == int(v[i]) else str(v[i]))) for i in range(len(enc))})

def si(x): return "si" if str(x).strip().lower() in ("si", "sí", "s", "true", "1") else "no"
digitos = lambda s: re.sub(r"\D", "", s or "")

# correos compartidos por muchas personas: casi siempre son de relleno o del propio local, no del cliente
cuenta_correo = Counter(f["Email"].strip().lower() for f in filas if f["Email"].strip())
correo_relleno = {e for e, n in cuenta_correo.items() if n >= 3}

salida, motivos = [], Counter()
for f in filas:
    juridica = f["Tipo"].lower().startswith("jur")
    extranjero = si(f["Es Extranjero"]) == "si"
    ced, ruc = digitos(f["Cédula"]), digitos(f["RUC"])
    ced_txt = f["Cédula"].strip().upper()
    if juridica:
        tipo, ident, ruc_ad = "ruc", ruc or ced, ""
    elif ced and len(ced) == 10 and not extranjero:
        tipo, ident, ruc_ad = "cedula", ced, ruc
    elif ruc and len(ruc) == 13:
        tipo, ident, ruc_ad = "ruc", ruc, ""
    elif extranjero and ced_txt:
        tipo, ident, ruc_ad = "pasaporte", re.sub(r"[^A-Z0-9]", "", ced_txt), ""
    else:
        tipo, ident, ruc_ad = "cedula", ced, ruc
    email = f["Email"].strip().lower()
    if email in correo_relleno: motivos["correo compartido por 3 o más personas: omitido"] += 1; email = ""
    nombre = f["Razón Social"].strip()
    comercial = f["Nombre Comercial"].strip()
    salida.append({"origen": "propietaria", "tipo_persona": "juridica" if juridica else "natural", "tipo_identificacion": tipo, "identificacion": ident,
                   "ruc_adicional": ruc_ad if ruc_ad != ident else "", "nombre": nombre, "nombre_comercial": "" if comercial == nombre else comercial,
                   "telefono": f["Teléfonos"].strip(), "email": email, "direccion": f["Dirección"].strip(),
                   "es_extranjero": si(f["Es Extranjero"]), "es_proveedor": si(f["Es Proveedor"]), "es_empleado": si(f["Es Empleado"])})
    motivos[f"tipo {tipo}"] += 1

os.makedirs(os.path.dirname(sal), exist_ok=True)
with open(sal, "w", newline="", encoding="utf-8-sig") as fh:
    w = csv.DictWriter(fh, fieldnames=list(salida[0].keys()), delimiter=";")
    w.writeheader(); w.writerows(salida)
os.chmod(sal, 0o600)
print(f"personas convertidas: {len(salida)} → {os.path.basename(sal)} (permisos 600, fuera de Git)")
for k, n in sorted(motivos.items()): print(f"  {k}: {n}")
print(f"  correos de relleno detectados: {len(correo_relleno)} (usados por {sum(cuenta_correo[e] for e in correo_relleno)} personas)")
