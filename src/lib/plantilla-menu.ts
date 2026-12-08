// Plantilla estructurada de menú, precios, insumos y recetas (AHP-003 §5). Funciones PURAS: validan y arman una vista
// previa; no escriben en la base. Los datos reales solo se cargan cuando la propietaria los entrega y los confirma; las
// recetas se aprueban después en la pantalla Recetas (versionadas), nunca directo desde un archivo.
//
// Formato: CSV con encabezado, separador «;» (Excel en español) o «,», decimales con coma o punto.

export type Fila = Record<string, string>;
export type Problema = { archivo: string; fila: number; campo: string; mensaje: string };
export type Plantilla = { menu: Fila[]; insumos: Fila[]; recetas: Fila[] };
export type VistaPrevia = {
  origen: "demo" | "propietaria";
  productos: { codigo: string; nombre: string; categoria: string; tipo: string; precios: { tamano: string; centavos: number }[] }[];
  insumos: { codigo: string; nombre: string; unidad: string; costo_centavos_base: number | null }[];
  recetas: { producto: string; tamano: string; lineas: { insumo: string; cantidad: number; unidad: string; merma_pct: number }[] }[];
  costo_receta_centavos: Record<string, number | null>;
};

const COLUMNAS = {
  menu: ["origen", "codigo", "nombre", "categoria", "tipo_categoria", "descripcion", "tamano", "precio_usd", "usa_masa", "admite_extras"],
  insumos: ["origen", "codigo", "nombre", "unidad", "tipo", "stock_minimo", "costo_usd"],
  recetas: ["origen", "producto_codigo", "tamano", "insumo_codigo", "cantidad", "merma_pct"],
} as const;
const TIPOS_CATEGORIA = ["pizza", "complemento", "bebida", "combo"];
const UNIDADES = ["g", "ml", "und"];
const TIPOS_INSUMO = ["ingrediente", "empaque", "bebida"];
const CODIGO = /^[A-Z0-9-]{2,25}$/;

/** CSV mínimo con comillas dobles; detecta «;» o «,» por el encabezado. */
export function leerCsv(texto: string): Fila[] {
  const lineas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "" && !l.startsWith("#"));
  if (!lineas.length) return [];
  const sep = lineas[0].includes(";") ? ";" : ",";
  const partir = (l: string) => { const out: string[] = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) { const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch; }
    out.push(cur); return out.map((x) => x.trim()); };
  const enc = partir(lineas[0]).map((h) => h.toLowerCase());
  return lineas.slice(1).map((l) => { const v = partir(l); return Object.fromEntries(enc.map((h, i) => [h, v[i] ?? ""])); });
}

/** «12,50» o «12.50» → 1250 centavos; null si no es un importe válido con hasta 2 decimales. */
export function aCentavos(s: string): number | null {
  const t = s.trim().replace(/^\$/, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
const numero = (s: string) => { const t = s.trim().replace(",", "."); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const siNo = (s: string) => (/^(si|sí|s|1|true)$/i.test(s.trim()) ? true : /^(no|n|0|false|)$/i.test(s.trim()) ? false : null);

export function validarPlantilla(p: Plantilla, opciones: { tamanos: string[] }): { problemas: Problema[]; vista: VistaPrevia | null } {
  const problemas: Problema[] = [];
  const mal = (archivo: string, fila: number, campo: string, mensaje: string) => problemas.push({ archivo, fila, campo, mensaje });
  for (const [archivo, filas] of Object.entries(p) as [keyof typeof COLUMNAS, Fila[]][]) {
    if (!filas.length) { mal(archivo, 0, "", "El archivo está vacío."); continue; }
    for (const c of COLUMNAS[archivo]) if (!(c in filas[0])) mal(archivo, 1, c, `Falta la columna «${c}».`);
  }
  if (problemas.length) return { problemas, vista: null };

  // origen: toda la plantilla debe declarar lo mismo; datos «propietaria» nunca se mezclan con «demo»
  const origenes = new Set([...p.menu, ...p.insumos, ...p.recetas].map((f) => f.origen.toLowerCase()));
  if ([...origenes].some((o) => o !== "demo" && o !== "propietaria")) mal("todas", 0, "origen", "El origen debe ser «demo» o «propietaria».");
  if (origenes.size > 1) mal("todas", 0, "origen", "No se mezclan datos de demostración con datos de la propietaria en la misma carga.");
  const origen = (origenes.has("propietaria") ? "propietaria" : "demo") as VistaPrevia["origen"];

  const productos = new Map<string, VistaPrevia["productos"][number] & { usaTamano: boolean }>();
  p.menu.forEach((f, i) => { const n = i + 2;
    const codigo = f.codigo.toUpperCase();
    if (!CODIGO.test(codigo)) mal("menu", n, "codigo", "Código: 2 a 25 letras mayúsculas, números o guiones.");
    if (!f.nombre) mal("menu", n, "nombre", "Falta el nombre.");
    if (!TIPOS_CATEGORIA.includes(f.tipo_categoria)) mal("menu", n, "tipo_categoria", `Tipo de categoría: ${TIPOS_CATEGORIA.join(", ")}.`);
    const tam = f.tamano.trim().toUpperCase();
    if (tam && !opciones.tamanos.includes(tam)) mal("menu", n, "tamano", `Tamaño «${f.tamano}» no existe (${opciones.tamanos.join(", ")}); vacío = tamaño único.`);
    const c = aCentavos(f.precio_usd);
    if (c == null || c <= 0) mal("menu", n, "precio_usd", "Precio con IVA mayor que cero y hasta 2 decimales (ej. 8,50).");
    if (siNo(f.usa_masa) == null) mal("menu", n, "usa_masa", "Usa masa: sí o no.");
    if (siNo(f.admite_extras) == null) mal("menu", n, "admite_extras", "Admite extras: sí o no.");
    const prev = productos.get(codigo);
    if (prev) {
      if (prev.nombre !== f.nombre) mal("menu", n, "nombre", `El código ${codigo} ya se usó con otro nombre («${prev.nombre}»).`);
      if (prev.usaTamano !== Boolean(tam)) mal("menu", n, "tamano", `${codigo}: o todas sus filas tienen tamaño o ninguna.`);
      if (prev.precios.some((x) => x.tamano === (tam || "ÚNICO"))) mal("menu", n, "tamano", `${codigo} repite el tamaño ${tam || "único"}.`);
      prev.precios.push({ tamano: tam || "ÚNICO", centavos: c ?? 0 });
    } else productos.set(codigo, { codigo, nombre: f.nombre, categoria: f.categoria, tipo: f.tipo_categoria, precios: [{ tamano: tam || "ÚNICO", centavos: c ?? 0 }], usaTamano: Boolean(tam) });
  });

  const insumos = new Map<string, VistaPrevia["insumos"][number]>();
  p.insumos.forEach((f, i) => { const n = i + 2;
    const codigo = f.codigo.toUpperCase();
    if (!CODIGO.test(codigo)) mal("insumos", n, "codigo", "Código: 2 a 25 letras mayúsculas, números o guiones.");
    if (insumos.has(codigo)) mal("insumos", n, "codigo", `Insumo ${codigo} repetido.`);
    if (!UNIDADES.includes(f.unidad)) mal("insumos", n, "unidad", "Unidad base: g, ml o und.");
    if (!TIPOS_INSUMO.includes(f.tipo)) mal("insumos", n, "tipo", `Tipo: ${TIPOS_INSUMO.join(", ")}.`);
    if (numero(f.stock_minimo || "0") == null) mal("insumos", n, "stock_minimo", "Stock mínimo: número ≥ 0.");
    // costo por kg, litro o unidad (como en la pantalla de Inventario); vacío = pendiente, nunca se inventa
    const costo = f.costo_usd.trim() === "" ? null : aCentavos(f.costo_usd);
    if (f.costo_usd.trim() !== "" && costo == null) mal("insumos", n, "costo_usd", "Costo por kg/l/unidad con hasta 2 decimales, o vacío si aún no se conoce.");
    insumos.set(codigo, { codigo, nombre: f.nombre, unidad: f.unidad, costo_centavos_base: costo == null ? null : f.unidad === "und" ? costo : costo / 1000 });
  });

  const recetas = new Map<string, VistaPrevia["recetas"][number]>();
  p.recetas.forEach((f, i) => { const n = i + 2;
    const prod = productos.get(f.producto_codigo.toUpperCase());
    const tam = f.tamano.trim().toUpperCase() || "ÚNICO";
    if (!prod) mal("recetas", n, "producto_codigo", `El producto ${f.producto_codigo} no está en el menú.`);
    else if (!prod.precios.some((x) => x.tamano === tam)) mal("recetas", n, "tamano", `${prod.codigo} no se vende en tamaño ${tam}.`);
    const ins = insumos.get(f.insumo_codigo.toUpperCase());
    if (!ins) mal("recetas", n, "insumo_codigo", `El insumo ${f.insumo_codigo} no está en la lista de insumos.`);
    const cant = numero(f.cantidad);
    if (cant == null || cant <= 0) mal("recetas", n, "cantidad", "Cantidad neta mayor que cero, en la unidad base del insumo.");
    const merma = numero(f.merma_pct || "0");
    if (merma == null || merma >= 100) mal("recetas", n, "merma_pct", "Merma estimada entre 0 y 99 %.");
    const clave = `${f.producto_codigo.toUpperCase()}·${tam}`;
    const r = recetas.get(clave) ?? { producto: f.producto_codigo.toUpperCase(), tamano: tam, lineas: [] };
    if (ins && r.lineas.some((l) => l.insumo === ins.codigo)) mal("recetas", n, "insumo_codigo", `${clave} repite el insumo ${ins.codigo}.`);
    if (ins) r.lineas.push({ insumo: ins.codigo, cantidad: cant ?? 0, unidad: ins.unidad, merma_pct: merma ?? 0 });
    recetas.set(clave, r);
  });

  // costo estimado por receta: null si algún insumo no tiene costo (se muestra «incompleto», no se inventa)
  const costo_receta_centavos: Record<string, number | null> = {};
  for (const [clave, r] of recetas) {
    let total: number | null = 0;
    for (const l of r.lineas) { const c = insumos.get(l.insumo)?.costo_centavos_base; if (c == null) { total = null; break; } total += (l.cantidad / (1 - l.merma_pct / 100)) * c; }
    costo_receta_centavos[clave] = total == null ? null : Math.round(total);
  }
  if (problemas.length) return { problemas, vista: null };
  return { problemas, vista: { origen, productos: [...productos.values()].map(({ usaTamano: _u, ...x }) => x), insumos: [...insumos.values()], recetas: [...recetas.values()], costo_receta_centavos } };
}
