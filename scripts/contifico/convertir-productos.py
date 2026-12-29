# Convierte Productos.xls (Contífico) a scripts/datos/contifico-productos.json: lista de precios del negocio (sin datos
# personales). Pizzas agrupadas por sabor con sus 4 tamaños; ingrediente adicional por tamaño; el resto, producto único.
import sys, json, re, xlrd
h = xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)
enc = [str(v).strip() for v in h.row_values(3)]
filas = [dict(zip(enc, h.row_values(r))) for r in range(4, h.nrows) if any(str(x).strip() for x in h.row_values(r))]
cent = lambda v: int(round(float(v or 0) * 100))
TAM = {"PER": "P", "PEQ": "PQ", "MED": "M", "FAM": "F", "FAMILIAR": "F"}
SABOR = {"2 ING": "PZ-CREA", "AMERICANA": "PZ-AMER", "HAWAIANA": "PZ-HAWA", "MEXICANA": "PZ-MEXI", "FUGAZZA": "PZ-FUGA", "POLLO BBQ": "PZ-POLLOBBQ",
         "CARNE BBQ": "PZ-CARNEBBQ", "CAMPESTRE": "PZ-CAMP", "SUPREMA": "PZ-SUPR", "RANCHERA": "PZ-RANCH", "MOZZARELLA": "PZ-MOZZ", "VEGETARIANA": "PZ-VEGE", "MARGARITA": "PZ-MARG"}
pizzas, extras, otros, sin_mapear = {}, {}, [], []
for f in filas:
    nombre = re.sub(r"\s+", " ", str(f["Nombre"]).strip().upper()).rstrip(".")
    cod, precio, iva = str(f["Código"]).strip(), cent(f["PVP1 + IVA"]), float(f["Porcentaje IVA"] or 0)
    m = re.match(r"PIZZA (?:(FAM|MED|PEQ|PER) )?(.+?)(?: (FAMILIAR|FAM|MED|PEQ|PER))?$", nombre)
    if nombre.startswith("ING") and "ADICIONAL" in nombre:
        t = TAM[nombre.split()[-1]]; extras[t] = {"precio_centavos": precio, "codigo_contifico": cod}; continue
    if m and nombre.startswith("PIZZA"):
        t = TAM.get(m.group(1) or m.group(3) or "")
        sabor = m.group(2).replace(" ING", " ING").strip()
        sabor = "2 ING" if sabor.startswith("2 ING") else sabor
        if t and sabor in SABOR:
            pizzas.setdefault(SABOR[sabor], {})[t] = {"precio_centavos": precio, "codigo_contifico": cod}; continue
        sin_mapear.append(nombre); continue
    cat = str(f["Categoría"]).strip().upper()
    if cat == "BEBIDAS": tipo, categoria, sin_inv = "bebida", "Bebidas", False
    elif nombre.startswith("CAJA") or nombre == "DOMICILIO": tipo, categoria, sin_inv = "complemento", "Cajas y domicilio", True
    else: tipo, categoria, sin_inv = "complemento", "Complementos", False
    otros.append({"codigo_contifico": cod, "nombre": str(f["Nombre"]).strip(), "categoria": categoria, "tipo_categoria": tipo, "precio_centavos": precio,
                  "iva": "15" if iva == 15 else str(int(iva)), "sin_inventario": sin_inv})
faltan = [(c, t) for c in SABOR.values() for t in ("P", "PQ", "M", "F") if t not in pizzas.get(c, {})]
out = {"fuente": "Contífico, exportación de productos (Presidencia, 2026-12-29). Precios de venta con IVA 15 % incluido (PVP1 + IVA).",
       "pizzas": pizzas, "ingrediente_adicional": extras, "otros": otros}
json.dump(out, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
print(f"pizzas: {len(pizzas)} sabores · faltan tamaños: {faltan} · ingrediente adicional: {sorted(extras)} · otros: {len(otros)} · sin mapear: {sin_mapear}")
from collections import Counter
print("otros por categoría:", dict(Counter(o['categoria'] for o in otros)))
