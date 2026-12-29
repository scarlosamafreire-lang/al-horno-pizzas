// AHP-004 §8: carga de los datos reales del negocio a partir de plantillas (Excel o CSV).
// Flujo: plantilla → archivo → VISTA PREVIA (validación fila por fila, duplicados en el archivo y contra la base, qué se
// crea, qué se actualiza y qué se omite) → CONFIRMACIÓN con la huella SHA-256 del mismo archivo → una sola transacción.
// Reglas que no se negocian:
//  • Columna «origen» obligatoria (demo | propietaria). En un ambiente de demostración solo entra «demo»; en el ambiente
//    del negocio solo «propietaria»: datos ficticios nunca quedan como datos definitivos del negocio, ni al revés.
//  • El mismo archivo no se importa dos veces (huella registrada en «importaciones», tabla de solo anexar).
//  • Las recetas entran como BORRADOR: la propietaria las revisa y aprueba en Recetas. Los usuarios entran con contraseña
//    temporal y deben cambiarla al ingresar. Nada se borra: una fila que no viene en el archivo no se toca.
import { createHash, randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { q, q1 } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { puede, ROLES, type Actor, type Permiso, type Rol } from "./seguridad/permisos";
import { leerCsv, aCentavos, type Fila } from "@/lib/plantilla-menu";
import { entradaLote } from "./inventario";
import { guardarProducto } from "./menu";
import { crearReceta, crearVersion } from "./recetas";
import { crearUsuario } from "./usuarios";
import { isCedula, isRuc } from "@/lib/sri/tax-id.js";
import { guardarProveedor } from "./compras";
import { libroXlsx } from "@/lib/exportar/xlsx";
import { leerXlsx, filasACsv, XlsxInvalido } from "@/lib/exportar/xlsx-leer";

export type TipoImportacion = "menu" | "extras" | "personas" | "insumos" | "recetas" | "inventario_inicial" | "proveedores" | "comisiones" | "usuarios";
type Col = { clave: string; titulo: string; ayuda: string; requerida?: boolean; lista?: string[] };
export type FilaPrevia = { fila: number; accion: "crear" | "actualizar" | "sin_cambios" | "error"; clave: string; resumen: string; problemas: string[] };
type Ctx = { tx?: PoolClient; actor: Actor };
type Spec = {
  titulo: string; descripcion: string; permisos: Permiso[]; columnas: Col[]; ejemplo: Fila[];
  /** Valida y clasifica; devuelve también el plan que «aplicar» ejecuta tal cual. */
  preparar: (filas: Fila[], ctx: Ctx) => Promise<{ previa: FilaPrevia[]; plan: unknown }>;
  aplicar: (tx: PoolClient, actor: Actor, plan: unknown) => Promise<Record<string, unknown>>;
};

const ORIGEN: Col = { clave: "origen", titulo: "Origen", ayuda: "«propietaria» para datos reales del negocio; «demo» solo en el ambiente de demostración.", requerida: true, lista: ["demo", "propietaria"] };
const CODIGO = /^[A-Z0-9-]{2,25}$/;
const num = (s: string | undefined) => { const t = (s ?? "").trim().replace(",", "."); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const siNo = (s: string | undefined) => (/^(si|sí|s|1|true)$/i.test((s ?? "").trim()) ? true : /^(no|n|0|false|)$/i.test((s ?? "").trim()) ? false : null);
const ambienteDemo = () => process.env.AHP_AMBIENTE !== "produccion";
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const IVA_TEXTO: Record<string, string> = { "15": "4", "0": "0", "5": "5", "8": "8", "13": "10", "no objeto": "6", "exento": "7" };

// ───────────────────────── Especificaciones ─────────────────────────
const SPECS: Record<TipoImportacion, Spec> = {
  insumos: {
    titulo: "Insumos", descripcion: "Ingredientes, empaques y bebidas con su unidad base y costo. El costo vacío queda pendiente (no se inventa).",
    permisos: ["inventario.ajustar"],
    columnas: [ORIGEN, { clave: "codigo", titulo: "Código", ayuda: "2 a 25 letras, números o guiones. Identifica el insumo.", requerida: true },
      { clave: "nombre", titulo: "Nombre", ayuda: "Nombre visible.", requerida: true }, { clave: "unidad", titulo: "Unidad base", ayuda: "g, ml o und.", requerida: true, lista: ["g", "ml", "und"] },
      { clave: "tipo", titulo: "Tipo", ayuda: "ingrediente, empaque o bebida.", requerida: true, lista: ["ingrediente", "empaque", "bebida"] },
      { clave: "stock_minimo", titulo: "Stock mínimo", ayuda: "En la unidad base. Vacío = 0." }, { clave: "costo_usd", titulo: "Costo (USD)", ayuda: "Por kg (g), por litro (ml) o por unidad (und). Vacío si aún no se conoce." }],
    ejemplo: [{ origen: "demo", codigo: "MOZZ", nombre: "Queso mozzarella", unidad: "g", tipo: "ingrediente", stock_minimo: "2000", costo_usd: "8,40" }],
    async preparar(filas, { tx }) {
      const existentes = new Map((await q<{ codigo: string; nombre: string; unidad: string; tipo: string; stock_minimo: string; costo_promedio: string | null }>("select codigo, nombre, unidad, tipo, stock_minimo, costo_promedio from insumos", [], tx)).map((x) => [x.codigo, x]));
      const vistos = new Set<string>();
      const plan: { codigo: string; nombre: string; unidad: string; tipo: string; minimo: number; costo: number | null; existe: boolean }[] = [];
      const previa = filas.map((f, i) => {
        const p: string[] = [], codigo = (f.codigo ?? "").trim().toUpperCase();
        if (!CODIGO.test(codigo)) p.push("Código: 2 a 25 letras mayúsculas, números o guiones.");
        if (vistos.has(codigo)) p.push(`Código ${codigo} repetido en el archivo.`); vistos.add(codigo);
        if (!(f.nombre ?? "").trim()) p.push("Falta el nombre.");
        if (!["g", "ml", "und"].includes(f.unidad)) p.push("Unidad base: g, ml o und.");
        if (!["ingrediente", "empaque", "bebida"].includes(f.tipo)) p.push("Tipo: ingrediente, empaque o bebida.");
        const minimo = num(f.stock_minimo || "0");
        if (minimo == null || minimo < 0) p.push("Stock mínimo: número mayor o igual a 0.");
        const c = (f.costo_usd ?? "").trim() === "" ? null : aCentavos(f.costo_usd);
        if ((f.costo_usd ?? "").trim() !== "" && c == null) p.push("Costo con hasta 2 decimales (ej. 8,40) o vacío.");
        const ex = existentes.get(codigo);
        if (ex && ex.unidad !== f.unidad) p.push(`El insumo ${codigo} ya existe en ${ex.unidad}: la unidad base no se cambia por importación.`);
        const costo = c == null ? null : f.unidad === "und" ? c : c / 1000; // centavos por unidad base
        const cambia = ex && (ex.nombre !== f.nombre.trim() || ex.tipo !== f.tipo || Number(ex.stock_minimo) !== minimo);
        if (!p.length) plan.push({ codigo, nombre: f.nombre.trim().slice(0, 80), unidad: f.unidad, tipo: f.tipo, minimo: minimo!, costo, existe: Boolean(ex) });
        return { fila: i + 2, clave: codigo, problemas: p, accion: p.length ? "error" : !ex ? "crear" : cambia ? "actualizar" : "sin_cambios",
          resumen: `${f.nombre} · ${f.unidad} · ${costo == null ? "costo pendiente" : `$${(c! / 100).toFixed(2).replace(".", ",")}/${f.unidad === "und" ? "und" : f.unidad === "g" ? "kg" : "l"}`}${ex && costo != null ? " (el costo de un insumo existente cambia solo con compras o inventario inicial)" : ""}` } as FilaPrevia;
      });
      return { previa, plan };
    },
    async aplicar(tx, actor, plan) {
      let creados = 0, actualizados = 0;
      for (const x of plan as { codigo: string; nombre: string; unidad: string; tipo: string; minimo: number; costo: number | null; existe: boolean }[]) {
        if (x.existe) { const r = await q1("update insumos set nombre=$2, tipo=$3, stock_minimo=$4 where codigo=$1 and (nombre<>$2 or tipo<>$3 or stock_minimo<>$4) returning id", [x.codigo, x.nombre, x.tipo, x.minimo], tx); if (r) actualizados++; }
        else { await q("insert into insumos(codigo, nombre, unidad, tipo, stock_minimo, costo_promedio) values ($1,$2,$3,$4,$5,$6)", [x.codigo, x.nombre, x.unidad, x.tipo, x.minimo, x.costo], tx); creados++; }
      }
      await auditar(tx, actor, "datos.importar_insumos", "insumo", null, { creados, actualizados });
      return { creados, actualizados };
    },
  },

  inventario_inicial: {
    titulo: "Inventario inicial", descripcion: "Existencias al empezar a operar, por lote, con su costo y caducidad. Entra como movimiento «inicial» en el kardex.",
    permisos: ["inventario.ajustar"],
    columnas: [ORIGEN, { clave: "insumo_codigo", titulo: "Código de insumo", ayuda: "Debe existir (impórtalo antes en Insumos).", requerida: true },
      { clave: "cantidad", titulo: "Cantidad", ayuda: "En la unidad base del insumo (g, ml o und).", requerida: true },
      { clave: "costo_usd", titulo: "Costo (USD)", ayuda: "Por kg, litro o unidad, como en Insumos.", requerida: true },
      { clave: "lote", titulo: "Lote", ayuda: "Código del lote o de la factura de compra. Vacío = INICIAL." }, { clave: "caduca_en", titulo: "Caduca", ayuda: "AAAA-MM-DD. Vacío si no caduca." }],
    ejemplo: [{ origen: "demo", insumo_codigo: "MOZZ", cantidad: "5000", costo_usd: "8,40", lote: "INICIAL-01", caduca_en: "2027-01-15" }],
    async preparar(filas, { tx }) {
      const ins = new Map((await q<{ id: string; codigo: string; unidad: string }>("select id, codigo, unidad from insumos", [], tx)).map((x) => [x.codigo, x]));
      const lotes = new Set((await q<{ k: string }>("select i.codigo || '|' || l.codigo k from lotes l join insumos i on i.id = l.insumo_id", [], tx)).map((x) => x.k));
      const plan: { insumo_id: string; cantidad: number; costo: number; lote: string; caduca: string | null; codigo: string }[] = [];
      const vistos = new Set<string>();
      const previa = filas.map((f, i) => {
        const p: string[] = [], codigo = (f.insumo_codigo ?? "").trim().toUpperCase(), x = ins.get(codigo);
        if (!x) p.push(`El insumo ${codigo || "(vacío)"} no existe: impórtalo primero.`);
        const cant = num(f.cantidad); if (cant == null || cant <= 0) p.push("Cantidad mayor que cero.");
        const c = aCentavos(f.costo_usd ?? ""); if (c == null) p.push("Costo con hasta 2 decimales (obligatorio en el inventario inicial).");
        const lote = ((f.lote ?? "").trim() || "INICIAL").slice(0, 60);
        const k = `${codigo}|${lote}`;
        if (vistos.has(k)) p.push(`Lote ${lote} repetido en el archivo para ${codigo}.`); vistos.add(k);
        if (lotes.has(k)) p.push(`Ya existe el lote ${lote} de ${codigo}: no se duplica.`);
        let cad = (f.caduca_en ?? "").trim();
        if (/^\d{5}$/.test(cad)) cad = new Date(Date.UTC(1899, 11, 30) + Number(cad) * 86_400_000).toISOString().slice(0, 10); // fecha de Excel
        if (cad && !/^\d{4}-\d{2}-\d{2}$/.test(cad)) p.push("Caducidad en formato AAAA-MM-DD.");
        if (!p.length) plan.push({ insumo_id: x!.id, cantidad: r3(cant!), costo: x!.unidad === "und" ? c! : c! / 1000, lote, caduca: cad || null, codigo });
        return { fila: i + 2, clave: k, problemas: p, accion: p.length ? "error" : "crear", resumen: `${cant ?? "?"} ${x?.unidad ?? ""} de ${codigo} · lote ${lote}${cad ? ` · caduca ${cad}` : ""}` } as FilaPrevia;
      });
      return { previa, plan };
    },
    async aplicar(tx, actor, plan) {
      const ps = plan as { insumo_id: string; cantidad: number; costo: number; lote: string; caduca: string | null; codigo: string }[];
      for (const x of ps) await entradaLote(tx, { insumo_id: x.insumo_id, cantidad: x.cantidad, costo_unitario: x.costo, codigo: x.lote, caduca_en: x.caduca, tipo: "inicial", motivo: "Inventario inicial importado", usuario_id: actor.usuarioId });
      await auditar(tx, actor, "datos.importar_inventario", "insumo", null, { lotes: ps.length });
      return { lotes: ps.length };
    },
  },

  menu: {
    titulo: "Menú y precios", descripcion: "Productos por categoría y tamaño con su precio con IVA. Un producto existente actualiza nombre, descripción y precios.",
    permisos: ["menu.gestionar"],
    columnas: [ORIGEN, { clave: "codigo", titulo: "Código", ayuda: "Identifica el producto (ej. PZ-MARG).", requerida: true }, { clave: "nombre", titulo: "Nombre", ayuda: "Nombre en el menú.", requerida: true },
      { clave: "categoria", titulo: "Categoría", ayuda: "Se crea si no existe.", requerida: true }, { clave: "tipo_categoria", titulo: "Tipo de categoría", ayuda: "pizza, complemento, bebida o combo.", requerida: true, lista: ["pizza", "complemento", "bebida", "combo"] },
      { clave: "descripcion", titulo: "Descripción", ayuda: "Opcional." }, { clave: "tamano", titulo: "Tamaño", ayuda: "Código del tamaño (P, M, F…); vacío = tamaño único." },
      { clave: "precio_usd", titulo: "Precio con IVA (USD)", ayuda: "Ej. 10,50.", requerida: true }, { clave: "usa_masa", titulo: "Usa masa", ayuda: "si / no.", lista: ["si", "no"] }, { clave: "admite_extras", titulo: "Admite extras", ayuda: "si / no.", lista: ["si", "no"] },
      { clave: "codigo_auxiliar", titulo: "Código auxiliar", ayuda: "Opcional: el código en Contífico u otro sistema." }, { clave: "unidad", titulo: "Unidad", ayuda: "Opcional: unidad, porción, botella… Vacío = unidad." },
      { clave: "iva", titulo: "IVA", ayuda: "Opcional: 15, 0, 5, 8, 13, no objeto o exento. Vacío = 15.", lista: ["15", "0", "5", "8", "13", "no objeto", "exento"] },
      { clave: "mostrar_pos", titulo: "Se muestra en Vender", ayuda: "Opcional: si / no. Vacío = si.", lista: ["si", "no"] },
      { clave: "sin_inventario", titulo: "No descuenta inventario", ayuda: "Opcional: si para servicios o cargos (domicilio, caja cobrada). Vacío = no.", lista: ["si", "no"] },
      { clave: "ingredientes_incluidos", titulo: "Ingredientes incluidos", ayuda: "Opcional: cuántos ingredientes a elección incluye el precio (0 a 4). Vacío = 0." }],
    ejemplo: [{ origen: "demo", codigo: "PZ-MARG", nombre: "Margarita", categoria: "Pizzas", tipo_categoria: "pizza", descripcion: "Salsa de tomate, mozzarella y albahaca", tamano: "M", precio_usd: "10,50", usa_masa: "si", admite_extras: "si" }],
    async preparar(filas, { tx }) {
      const tam = new Map((await q<{ id: string; codigo: string }>("select id, codigo from tamanos", [], tx)).map((x) => [x.codigo.toUpperCase(), x.id]));
      const prods = new Map((await q<{ id: string; codigo: string; nombre: string }>("select id, codigo, nombre from productos", [], tx)).map((x) => [x.codigo, x]));
      const cats = new Map((await q<{ id: string; nombre: string; tipo: string }>("select id, nombre, tipo from categorias", [], tx)).map((x) => [x.nombre.toLowerCase(), x]));
      const grupo = new Map<string, { codigo: string; nombre: string; descripcion: string; categoria: string; tipo: string; usa_masa: boolean; admite_extras: boolean; codigo_auxiliar: string | null; unidad: string; iva_codigo: string; mostrar_pos: boolean; sin_inventario: boolean; ingredientes_incluidos: number; precios: { tamano_id: string | null; precio_centavos: number; tam: string }[]; filas: number[] }>();
      const problemasPorFila = new Map<number, string[]>();
      filas.forEach((f, i) => {
        const n = i + 2, p: string[] = [], codigo = (f.codigo ?? "").trim().toUpperCase();
        if (!CODIGO.test(codigo)) p.push("Código: 2 a 25 letras mayúsculas, números o guiones.");
        if (!(f.nombre ?? "").trim()) p.push("Falta el nombre.");
        if (!(f.categoria ?? "").trim()) p.push("Falta la categoría.");
        if (!["pizza", "complemento", "bebida", "combo"].includes(f.tipo_categoria)) p.push("Tipo de categoría: pizza, complemento, bebida o combo.");
        const cat = cats.get((f.categoria ?? "").trim().toLowerCase());
        if (cat && cat.tipo !== f.tipo_categoria) p.push(`La categoría «${cat.nombre}» ya existe como ${cat.tipo}.`);
        const t = (f.tamano ?? "").trim().toUpperCase();
        if (t && !tam.has(t)) p.push(`Tamaño «${t}» no existe (${[...tam.keys()].join(", ")}); vacío = único.`);
        const c = aCentavos(f.precio_usd ?? ""); if (c == null || c <= 0) p.push("Precio con IVA mayor que cero y hasta 2 decimales.");
        const um = siNo(f.usa_masa), ae = siNo(f.admite_extras);
        if (um == null) p.push("Usa masa: si o no."); if (ae == null) p.push("Admite extras: si o no.");
        const ivaTxt = (f.iva ?? "").trim().toLowerCase(), iva = ivaTxt === "" ? "4" : IVA_TEXTO[ivaTxt.replace("%", "").trim()];
        if (!iva) p.push("IVA: 15, 0, 5, 8, 13, no objeto o exento.");
        const mp = (f.mostrar_pos ?? "").trim() === "" ? true : siNo(f.mostrar_pos); if (mp == null) p.push("Se muestra en Vender: si o no.");
        const si_ = (f.sin_inventario ?? "").trim() === "" ? false : siNo(f.sin_inventario); if (si_ == null) p.push("No descuenta inventario: si o no.");
        const inclTxt = (f.ingredientes_incluidos ?? "").trim(), incl = inclTxt === "" ? 0 : Number(inclTxt);
        if (!Number.isInteger(incl) || incl < 0 || incl > 4) p.push("Ingredientes incluidos: de 0 a 4.");
        const aux = (f.codigo_auxiliar ?? "").trim() || null; if (aux && aux.length > 40) p.push("Código auxiliar: hasta 40 caracteres.");
        const g = grupo.get(codigo);
        if (g) {
          if (g.nombre !== f.nombre.trim()) p.push(`El código ${codigo} aparece con otro nombre («${g.nombre}»).`);
          if (g.precios.some((x) => x.tam === (t || "ÚNICO"))) p.push(`${codigo} repite el tamaño ${t || "único"}.`);
          if ((g.precios[0].tamano_id == null) !== !t) p.push(`${codigo}: o todas sus filas tienen tamaño o ninguna.`);
        }
        problemasPorFila.set(n, p);
        if (!p.length) {
          const x = g ?? { codigo, nombre: f.nombre.trim(), descripcion: (f.descripcion ?? "").trim(), categoria: f.categoria.trim(), tipo: f.tipo_categoria, usa_masa: um!, admite_extras: ae!, codigo_auxiliar: aux, unidad: ((f.unidad ?? "").trim().toLowerCase() || "unidad").slice(0, 30), iva_codigo: iva!, mostrar_pos: mp!, sin_inventario: si_!, ingredientes_incluidos: incl, precios: [], filas: [] };
          x.precios.push({ tamano_id: t ? tam.get(t)! : null, precio_centavos: c!, tam: t || "ÚNICO" }); x.filas.push(n);
          grupo.set(codigo, x);
        }
      });
      const previa: FilaPrevia[] = filas.map((f, i) => {
        const n = i + 2, p = problemasPorFila.get(n)!, codigo = (f.codigo ?? "").trim().toUpperCase(), ex = prods.get(codigo);
        return { fila: n, clave: `${codigo}·${(f.tamano ?? "").trim().toUpperCase() || "ÚNICO"}`, problemas: p, accion: p.length ? "error" : ex ? "actualizar" : "crear",
          resumen: `${f.nombre} ${(f.tamano ?? "").trim()} · $${f.precio_usd} · ${f.categoria}${ex ? " (reemplaza sus precios)" : ""}` };
      });
      return { previa, plan: [...grupo.values()].map((g) => ({ ...g, id: prods.get(g.codigo)?.id ?? null, categoria_id: cats.get(g.categoria.toLowerCase())?.id ?? null })) };
    },
    async aplicar(tx, actor, plan) {
      let creados = 0, actualizados = 0, categorias = 0;
      for (const g of plan as { id: string | null; codigo: string; nombre: string; descripcion: string; categoria: string; categoria_id: string | null; tipo: string; usa_masa: boolean; admite_extras: boolean; codigo_auxiliar: string | null; unidad: string; iva_codigo: string; mostrar_pos: boolean; sin_inventario: boolean; ingredientes_incluidos: number; precios: { tamano_id: string | null; precio_centavos: number }[] }[]) {
        let cat = g.categoria_id ?? (await q1<{ id: string }>("select id from categorias where lower(nombre)=lower($1)", [g.categoria], tx))?.id;
        if (!cat) { cat = (await q1<{ id: string }>("insert into categorias(nombre, tipo, orden) values ($1,$2,(select coalesce(max(orden),0)+1 from categorias)) returning id", [g.categoria.slice(0, 60), g.tipo], tx))!.id; categorias++; }
        await guardarProducto(tx, actor, { id: g.id ?? undefined, codigo: g.codigo, nombre: g.nombre, descripcion: g.descripcion, categoria_id: cat, usa_tamano: g.precios.some((x) => x.tamano_id), usa_masa: g.usa_masa, admite_extras: g.admite_extras, activo: true, codigo_auxiliar: g.codigo_auxiliar, unidad: g.unidad, iva_codigo: g.iva_codigo, mostrar_pos: g.mostrar_pos, sin_inventario: g.sin_inventario, ingredientes_incluidos: g.ingredientes_incluidos,
          precios: g.precios.map((x) => ({ tamano_id: x.tamano_id, precio_centavos: x.precio_centavos })) });
        if (g.id) actualizados++; else creados++;
      }
      return { productos_creados: creados, productos_actualizados: actualizados, categorias_creadas: categorias };
    },
  },

  extras: {
    titulo: "Ingredientes adicionales", descripcion: "Ingredientes que se agregan a una pizza, con su precio con IVA por tamaño. Un ingrediente existente actualiza su nombre y sus precios; su receta se configura en Recetas.",
    permisos: ["menu.gestionar"],
    columnas: [ORIGEN, { clave: "codigo", titulo: "Código", ayuda: "Identifica el ingrediente (ej. EX-JAMON).", requerida: true }, { clave: "nombre", titulo: "Nombre", ayuda: "Nombre en la comanda y en el menú.", requerida: true },
      { clave: "tamano", titulo: "Tamaño", ayuda: "Código del tamaño (P, PQ, M, F…).", requerida: true }, { clave: "precio_usd", titulo: "Precio con IVA (USD)", ayuda: "Ej. 0,75. Puede ser 0.", requerida: true },
      { clave: "activo", titulo: "Activo", ayuda: "Opcional: no para retirarlo de la venta (no se borra). Vacío = si.", lista: ["si", "no"] }],
    ejemplo: [{ origen: "demo", codigo: "EX-JAMON", nombre: "Jamón", tamano: "M", precio_usd: "1,50" }],
    async preparar(filas, { tx }) {
      const tam = new Map((await q<{ id: string; codigo: string }>("select id, codigo from tamanos", [], tx)).map((x) => [x.codigo.toUpperCase(), x.id]));
      const exist = new Map((await q<{ id: string; codigo: string }>("select id, codigo from extras", [], tx)).map((x) => [x.codigo, x.id]));
      const grupo = new Map<string, { id: string | null; codigo: string; nombre: string; activo: boolean; precios: { tamano_id: string; precio_centavos: number; tam: string }[] }>();
      const previa: FilaPrevia[] = filas.map((f, i) => {
        const p: string[] = [], codigo = (f.codigo ?? "").trim().toUpperCase(), nombre = (f.nombre ?? "").trim(), t = (f.tamano ?? "").trim().toUpperCase();
        if (!CODIGO.test(codigo)) p.push("Código: 2 a 25 letras mayúsculas, números o guiones.");
        if (nombre.length < 2) p.push("Falta el nombre.");
        if (!tam.has(t)) p.push(`Tamaño «${t || "(vacío)"}» no existe (${[...tam.keys()].join(", ")}).`);
        const c = (f.precio_usd ?? "").trim() === "0" ? 0 : aCentavos(f.precio_usd ?? "");
        if (c == null || c < 0) p.push("Precio con IVA de 0 o más, hasta 2 decimales.");
        const act = (f.activo ?? "").trim() === "" ? true : siNo(f.activo); if (act == null) p.push("Activo: si o no.");
        const g = grupo.get(codigo);
        if (g && g.nombre !== nombre) p.push(`El código ${codigo} aparece con otro nombre («${g.nombre}»).`);
        if (g?.precios.some((x) => x.tam === t)) p.push(`${codigo} repite el tamaño ${t}.`);
        if (!p.length) {
          const x = g ?? { id: exist.get(codigo) ?? null, codigo, nombre, activo: act!, precios: [] };
          x.precios.push({ tamano_id: tam.get(t)!, precio_centavos: c!, tam: t }); grupo.set(codigo, x);
        }
        return { fila: i + 2, clave: `${codigo}·${t}`, problemas: p, accion: p.length ? "error" : exist.has(codigo) ? "actualizar" : "crear", resumen: `${nombre} ${t} · $${f.precio_usd}` };
      });
      return { previa, plan: [...grupo.values()] };
    },
    async aplicar(tx, actor, plan) {
      exigir(actor, "menu.gestionar");
      let creados = 0, actualizados = 0;
      for (const g of plan as { id: string | null; codigo: string; nombre: string; activo: boolean; precios: { tamano_id: string; precio_centavos: number }[] }[]) {
        const id = (await q1<{ id: string }>(`insert into extras(codigo, nombre, activo) values ($1,$2,$3)
          on conflict (codigo) do update set nombre = excluded.nombre, activo = excluded.activo returning id`, [g.codigo, g.nombre.slice(0, 80), g.activo], tx))!.id;
        for (const pr of g.precios) await q(`insert into extra_precios(extra_id, tamano_id, precio_centavos) values ($1,$2,$3)
          on conflict (extra_id, tamano_id) do update set precio_centavos = excluded.precio_centavos`, [id, pr.tamano_id, pr.precio_centavos], tx);
        await auditar(tx, actor, g.id ? "menu.extra_actualizado" : "menu.extra_creado", "extra", id, { codigo: g.codigo, precios: g.precios, activo: g.activo });
        if (g.id) actualizados++; else creados++;
      }
      return { extras_creados: creados, extras_actualizados: actualizados };
    },
  },

  personas: {
    titulo: "Personas (clientes)", descripcion: "Clientes con su identificación y contacto (por ejemplo, exportados de Contífico). Una identificación que no pasa el dígito verificador entra marcada «por revisar»: no se puede facturar hasta corregirla. Una persona que ya existe (misma identificación) solo se completa: no se borra nada.",
    permisos: ["clientes.gestionar"],
    columnas: [ORIGEN, { clave: "tipo_persona", titulo: "Tipo de persona", ayuda: "natural o juridica. Vacío = natural.", lista: ["natural", "juridica"] },
      { clave: "tipo_identificacion", titulo: "Tipo de identificación", ayuda: "cedula, ruc o pasaporte.", requerida: true, lista: ["cedula", "ruc", "pasaporte"] },
      { clave: "identificacion", titulo: "Identificación", ayuda: "Número sin puntos ni guiones.", requerida: true },
      { clave: "ruc_adicional", titulo: "RUC adicional", ayuda: "Opcional: el RUC de una persona natural identificada con cédula." },
      { clave: "nombre", titulo: "Nombre o razón social", ayuda: "Como va en la factura.", requerida: true },
      { clave: "nombre_comercial", titulo: "Nombre comercial", ayuda: "Opcional." }, { clave: "telefono", titulo: "Teléfono", ayuda: "Opcional. 8 a 15 dígitos." },
      { clave: "email", titulo: "Correo", ayuda: "Opcional." }, { clave: "direccion", titulo: "Dirección", ayuda: "Opcional." },
      { clave: "es_extranjero", titulo: "Es extranjero", ayuda: "si / no. Vacío = no.", lista: ["si", "no"] },
      { clave: "es_proveedor", titulo: "Es proveedor", ayuda: "si / no. Vacío = no.", lista: ["si", "no"] },
      { clave: "es_empleado", titulo: "Es empleado", ayuda: "si / no. Vacío = no.", lista: ["si", "no"] }],
    ejemplo: [{ origen: "demo", tipo_persona: "natural", tipo_identificacion: "cedula", identificacion: "1710034065", ruc_adicional: "", nombre: "Cliente Ficticio Demo", nombre_comercial: "", telefono: "0990000001", email: "cliente@demo.alhorno.test", direccion: "Calle Ficticia 1", es_extranjero: "no", es_proveedor: "no", es_empleado: "no" }],
    async preparar(filas, { tx }) {
      const exist = new Map((await q<{ id: string; k: string }>("select id, tipo_identificacion || '|' || identificacion k from clientes where identificacion is not null", [], tx)).map((x) => [x.k, x.id]));
      const tels = new Map((await q<{ id: string; telefono: string }>("select id, telefono from clientes where telefono is not null", [], tx)).map((x) => [x.telefono, x.id]));
      const vistos = new Set<string>(), telsArchivo = new Set<string>();
      const plan: Record<string, unknown>[] = [];
      const previa: FilaPrevia[] = filas.map((f, i) => {
        const p: string[] = [], notas: string[] = [];
        const tipo = (f.tipo_identificacion ?? "").trim().toLowerCase(), id = (f.identificacion ?? "").replace(/[\s.-]/g, "").toUpperCase();
        const tp = ((f.tipo_persona ?? "").trim().toLowerCase() || "natural").replace("jurídica", "juridica");
        const nombre = (f.nombre ?? "").trim();
        if (!["cedula", "ruc", "pasaporte"].includes(tipo)) p.push("Tipo de identificación: cedula, ruc o pasaporte.");
        if (!id) p.push("Falta la identificación.");
        if (id === "9999999999" || id === "9999999999999") p.push("Consumidor final: no se registra como persona.");
        if (!["natural", "juridica"].includes(tp)) p.push("Tipo de persona: natural o juridica.");
        if (nombre.length < 2) p.push("Falta el nombre o razón social.");
        const valida = tipo === "cedula" ? isCedula(id) : tipo === "ruc" ? isRuc(id) : /^[A-Z0-9]{5,20}$/.test(id);
        if (id && !valida && !p.length) notas.push("identificación por revisar");
        const k = `${tipo}|${id}`;
        if (vistos.has(k)) p.push("Identificación repetida en el archivo."); vistos.add(k);
        let ruc = (f.ruc_adicional ?? "").replace(/\D/g, "") || null;
        if (ruc && (!isRuc(ruc) || tipo !== "cedula")) { notas.push("RUC adicional omitido (no válido o la identificación ya es RUC)"); ruc = null; }
        let tel: string | null = (f.telefono ?? "").replace(/[\s()-]/g, "").split(/[,;/]/)[0] || null;
        if (tel && !/^\+?\d{8,15}$/.test(tel)) { notas.push("teléfono omitido (formato no válido)"); tel = null; }
        if (tel && ((tels.has(tel) && tels.get(tel) !== exist.get(k)) || telsArchivo.has(tel))) { notas.push("teléfono omitido (ya lo tiene otra persona)"); tel = null; }
        if (tel) telsArchivo.add(tel);
        let email: string | null = (f.email ?? "").trim().toLowerCase() || null;
        if (email && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) { notas.push("correo omitido (formato no válido)"); email = null; }
        const sn = (v: string | undefined) => siNo(v) ?? false;
        const accion = p.length ? "error" : exist.has(k) ? "actualizar" : "crear";
        if (!p.length) plan.push({ id: exist.get(k) ?? null, tipo_persona: tp, tipo_identificacion: tipo, identificacion: id.slice(0, 20), por_revisar: !valida, ruc_adicional: ruc,
          nombre: nombre.slice(0, 120), nombre_comercial: (f.nombre_comercial ?? "").trim() === nombre ? "" : (f.nombre_comercial ?? "").trim().slice(0, 120), telefono: tel, email,
          direccion: (f.direccion ?? "").trim().slice(0, 300), es_extranjero: sn(f.es_extranjero), es_proveedor: sn(f.es_proveedor), es_empleado: sn(f.es_empleado) });
        return { fila: i + 2, accion, clave: k, problemas: p, resumen: `${nombre || "(sin nombre)"} · ${tipo} ${id}${notas.length ? ` · ${notas.join(" · ")}` : ""}` };
      });
      return { previa, plan };
    },
    async aplicar(tx, actor, plan) {
      exigir(actor, "clientes.gestionar");
      let creadas = 0, completadas = 0, porRevisar = 0;
      const origen = "importacion";
      for (const x of plan as { id: string | null; tipo_persona: string; tipo_identificacion: string; identificacion: string; por_revisar: boolean; ruc_adicional: string | null; nombre: string; nombre_comercial: string; telefono: string | null; email: string | null; direccion: string; es_extranjero: boolean; es_proveedor: boolean; es_empleado: boolean }[]) {
        if (x.por_revisar) porRevisar++;
        if (x.id) {
          // completar sin borrar: solo llena lo vacío; nombre, tipo y marcas se actualizan
          await q(`update clientes set nombre=$2, tipo_persona=$3, nombre_comercial=case when $4 <> '' then $4 else nombre_comercial end, ruc_adicional=coalesce(ruc_adicional, $5),
              telefono=coalesce(telefono, $6), email=coalesce(email, $7), direccion=case when direccion = '' then $8 else direccion end,
              es_extranjero=$9, es_proveedor=es_proveedor or $10, es_empleado=es_empleado or $11 where id=$1`,
            [x.id, x.nombre, x.tipo_persona, x.nombre_comercial, x.ruc_adicional, x.telefono, x.email, x.direccion, x.es_extranjero, x.es_proveedor, x.es_empleado], tx);
          completadas++;
        } else {
          await q(`insert into clientes(nombre, tipo_persona, tipo_identificacion, identificacion, identificacion_por_revisar, ruc_adicional, nombre_comercial, telefono, email, direccion,
              es_extranjero, es_proveedor, es_empleado, origen) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
            [x.nombre, x.tipo_persona, x.tipo_identificacion, x.identificacion, x.por_revisar, x.ruc_adicional, x.nombre_comercial, x.telefono, x.email, x.direccion, x.es_extranjero, x.es_proveedor, x.es_empleado, origen], tx);
          creadas++;
        }
      }
      await auditar(tx, actor, "crm.personas_importadas", "cliente", null, { creadas, completadas, por_revisar: porRevisar });
      return { personas_creadas: creadas, personas_completadas: completadas, identificaciones_por_revisar: porRevisar };
    },
  },

  recetas: {
    titulo: "Recetas (borrador)", descripcion: "Fórmula por producto y tamaño. Entra como BORRADOR: la propietaria la revisa y aprueba en Recetas antes de que descuente inventario.",
    permisos: ["recetas.gestionar"],
    columnas: [ORIGEN, { clave: "producto_codigo", titulo: "Código de producto", ayuda: "Debe existir en el menú.", requerida: true }, { clave: "tamano", titulo: "Tamaño", ayuda: "P, M, F… o vacío si es único." },
      { clave: "insumo_codigo", titulo: "Código de insumo", ayuda: "Debe existir en Insumos.", requerida: true }, { clave: "cantidad", titulo: "Cantidad neta", ayuda: "En la unidad base del insumo.", requerida: true },
      { clave: "merma_pct", titulo: "Merma %", ayuda: "Pérdida estimada al preparar (0 a 99)." }],
    ejemplo: [{ origen: "demo", producto_codigo: "PZ-MARG", tamano: "M", insumo_codigo: "MOZZ", cantidad: "150", merma_pct: "2" }],
    async preparar(filas, { tx }) {
      const prods = new Map((await q<{ id: string; codigo: string; nombre: string }>("select id, codigo, nombre from productos", [], tx)).map((x) => [x.codigo, x]));
      const ins = new Map((await q<{ id: string; codigo: string; unidad: string; costo_promedio: string | null }>("select id, codigo, unidad, costo_promedio from insumos", [], tx)).map((x) => [x.codigo, x]));
      const tam = new Map((await q<{ id: string; codigo: string }>("select id, codigo from tamanos", [], tx)).map((x) => [x.codigo.toUpperCase(), x.id]));
      const precios = new Set((await q<{ k: string }>("select pr.codigo || '|' || coalesce(t.codigo, '') k from precios p join productos pr on pr.id = p.producto_id left join tamanos t on t.id = p.tamano_id", [], tx)).map((x) => x.k.toUpperCase()));
      const recetas = new Map<string, { producto_id: string; nombre: string; tamano_id: string | null; componentes: { insumo_id: string; cantidad: number; merma_pct: number }[] }>();
      const previa = filas.map((f, i) => {
        const p: string[] = [], pc = (f.producto_codigo ?? "").trim().toUpperCase(), t = (f.tamano ?? "").trim().toUpperCase(), ic = (f.insumo_codigo ?? "").trim().toUpperCase();
        const pr = prods.get(pc), x = ins.get(ic);
        if (!pr) p.push(`El producto ${pc || "(vacío)"} no existe en el menú.`);
        else if (!precios.has(`${pc}|${t}`)) p.push(`${pc} no se vende en tamaño ${t || "único"}.`);
        if (t && !tam.has(t)) p.push(`Tamaño ${t} no existe.`);
        if (!x) p.push(`El insumo ${ic || "(vacío)"} no existe.`);
        const cant = num(f.cantidad); if (cant == null || cant <= 0) p.push("Cantidad neta mayor que cero.");
        const merma = num(f.merma_pct || "0"); if (merma == null || merma < 0 || merma >= 100) p.push("Merma entre 0 y 99 %.");
        const k = `${pc}·${t || "ÚNICO"}`;
        const r = recetas.get(k) ?? (pr ? { producto_id: pr.id, nombre: `${pr.nombre}${t ? ` ${t}` : ""}`, tamano_id: t ? tam.get(t) ?? null : null, componentes: [] } : null);
        if (r && x && r.componentes.some((c) => c.insumo_id === x.id)) p.push(`${k} repite el insumo ${ic}.`);
        if (!p.length && r) { r.componentes.push({ insumo_id: x!.id, cantidad: r3(cant!), merma_pct: merma! }); recetas.set(k, r); }
        return { fila: i + 2, clave: `${k}·${ic}`, problemas: p, accion: p.length ? "error" : "crear", resumen: `${k}: ${cant ?? "?"} ${x?.unidad ?? ""} de ${ic}${x && x.costo_promedio == null ? " (insumo sin costo: costo de receta incompleto)" : ""}` } as FilaPrevia;
      });
      return { previa, plan: [...recetas.values()] };
    },
    async aplicar(tx, actor, plan) {
      let borradores = 0;
      for (const r of plan as { producto_id: string; nombre: string; tamano_id: string | null; componentes: { insumo_id: string; cantidad: number; merma_pct: number }[] }[]) {
        const ex = await q1<{ id: string }>("select id from recetas where clase='producto' and producto_id=$1 and tamano_id is not distinct from $2 and modalidad is null", [r.producto_id, r.tamano_id], tx);
        const id = ex?.id ?? await crearReceta(tx, actor, { nombre: r.nombre, clase: "producto", producto_id: r.producto_id, tamano_id: r.tamano_id });
        await crearVersion(tx, actor, id, { componentes: r.componentes, notas: "Borrador importado desde plantilla: revisar y aprobar." });
        borradores++;
      }
      return { borradores };
    },
  },

  proveedores: {
    titulo: "Proveedores", descripcion: "Proveedores de insumos. Se identifican por RUC o, si no tienen, por nombre.",
    permisos: ["compras.gestionar"],
    columnas: [ORIGEN, { clave: "nombre", titulo: "Nombre", ayuda: "Razón social o nombre comercial.", requerida: true }, { clave: "ruc", titulo: "RUC", ayuda: "13 dígitos. Opcional." },
      { clave: "contacto", titulo: "Contacto", ayuda: "Opcional." }, { clave: "telefono", titulo: "Teléfono", ayuda: "Opcional." }, { clave: "email", titulo: "Correo", ayuda: "Opcional." }],
    ejemplo: [{ origen: "demo", nombre: "Lácteos Demo S.A.", ruc: "", contacto: "Ventas", telefono: "", email: "ventas@lacteos.demo.test" }],
    async preparar(filas, { tx }) {
      const ex = await q<{ id: string; nombre: string; ruc: string | null }>("select id, nombre, ruc from proveedores", [], tx);
      const vistos = new Set<string>();
      const plan: Record<string, string | null>[] = [];
      const previa = filas.map((f, i) => {
        const p: string[] = [], nombre = (f.nombre ?? "").trim(), ruc = (f.ruc ?? "").trim();
        if (nombre.length < 2) p.push("Falta el nombre.");
        if (ruc && !/^\d{13}$/.test(ruc)) p.push("El RUC tiene 13 dígitos.");
        if ((f.email ?? "").trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) p.push("Correo no válido.");
        const clave = ruc || nombre.toLowerCase();
        if (vistos.has(clave)) p.push("Proveedor repetido en el archivo."); vistos.add(clave);
        const dup = ex.find((x) => (ruc && x.ruc === ruc) || x.nombre.toLowerCase() === nombre.toLowerCase());
        if (!p.length && !dup) plan.push({ nombre, ruc: ruc || null, contacto: (f.contacto ?? "").trim() || null, telefono: (f.telefono ?? "").trim() || null, email: (f.email ?? "").trim() || null });
        return { fila: i + 2, clave, problemas: p, accion: p.length ? "error" : dup ? "sin_cambios" : "crear", resumen: `${nombre}${ruc ? ` · RUC ${ruc}` : ""}${dup ? " (ya existe: se deja como está)" : ""}` } as FilaPrevia;
      });
      return { previa, plan };
    },
    async aplicar(tx, actor, plan) {
      const ps = plan as { nombre: string; ruc: string | null; contacto: string | null; telefono: string | null; email: string | null }[];
      for (const x of ps) await guardarProveedor(tx, actor, { nombre: x.nombre, ruc: x.ruc ?? undefined, contacto: x.contacto ?? undefined, telefono: x.telefono ?? undefined, email: x.email ?? undefined });
      return { proveedores_creados: ps.length };
    },
  },

  comisiones: {
    titulo: "Comisiones de plataformas", descripcion: "Porcentaje de comisión de cada contrato (PedidosYa, Uber Eats). No activa ninguna integración.",
    permisos: ["canales.gestionar"],
    columnas: [ORIGEN, { clave: "canal", titulo: "Plataforma", ayuda: "pedidosya o ubereats.", requerida: true, lista: ["pedidosya", "ubereats"] },
      { clave: "comision_pct", titulo: "Comisión %", ayuda: "Del contrato vigente, ej. 25,5.", requerida: true }, { clave: "local_externo", titulo: "Código del local", ayuda: "Identificador del local en la plataforma. Opcional." }],
    ejemplo: [{ origen: "demo", canal: "pedidosya", comision_pct: "25", local_externo: "" }],
    async preparar(filas, { tx }) {
      const ex = new Map((await q<{ canal: string; comision_pct: string | null }>("select canal, comision_pct from integraciones", [], tx)).map((x) => [x.canal, x]));
      const vistos = new Set<string>();
      const plan: { canal: string; pct: number; local: string | null }[] = [];
      const previa = filas.map((f, i) => {
        const p: string[] = [], canal = (f.canal ?? "").trim().toLowerCase();
        if (!["pedidosya", "ubereats"].includes(canal)) p.push("Plataforma: pedidosya o ubereats.");
        if (vistos.has(canal)) p.push("Plataforma repetida en el archivo."); vistos.add(canal);
        const pct = num(f.comision_pct); if (pct == null || pct < 0 || pct >= 100) p.push("Comisión entre 0 y 99,99 %.");
        if (!p.length) plan.push({ canal, pct: pct!, local: (f.local_externo ?? "").trim() || null });
        const antes = ex.get(canal)?.comision_pct;
        return { fila: i + 2, clave: canal, problemas: p, accion: p.length ? "error" : antes != null && Number(antes) === pct ? "sin_cambios" : "actualizar", resumen: `${canal}: ${antes == null ? "sin contrato" : `${antes} %`} → ${pct ?? "?"} %` } as FilaPrevia;
      });
      return { previa, plan };
    },
    async aplicar(tx, actor, plan) {
      const ps = plan as { canal: string; pct: number; local: string | null }[];
      for (const x of ps) await q("update integraciones set comision_pct=$2, local_externo=coalesce($3, local_externo), actualizado_en=now() where canal=$1", [x.canal, x.pct, x.local], tx);
      await auditar(tx, actor, "datos.importar_comisiones", "integracion", null, { contratos: ps });
      return { contratos: ps.length };
    },
  },

  usuarios: {
    titulo: "Usuarios", descripcion: "Cuentas del personal con su rol. Cada una recibe una contraseña temporal que debe cambiar al ingresar.",
    permisos: ["usuarios.gestionar"],
    columnas: [ORIGEN, { clave: "email", titulo: "Correo", ayuda: "Con el que ingresa. En demostración solo dominios ficticios (.test o .example).", requerida: true },
      { clave: "nombre", titulo: "Nombre", ayuda: "Nombre visible en caja, cocina y bitácora.", requerida: true },
      { clave: "rol", titulo: "Rol", ayuda: "administracion, caja, cocina, despacho o consulta.", requerida: true, lista: ["administracion", "caja", "cocina", "despacho", "consulta"] }],
    ejemplo: [{ origen: "demo", email: "cajera2@demo.alhorno.test", nombre: "Cajera Dos Demo", rol: "caja" }],
    async preparar(filas, { tx }) {
      const ex = new Set((await q<{ email: string }>("select email from usuarios", [], tx)).map((x) => x.email));
      const vistos = new Set<string>();
      const plan: { email: string; nombre: string; rol: Rol }[] = [];
      const previa = filas.map((f, i) => {
        const p: string[] = [], email = (f.email ?? "").trim().toLowerCase(), rol = (f.rol ?? "").trim() as Rol;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) p.push("Correo no válido.");
        // demostración: nunca correos que puedan ser de personas reales (§13: sin datos personales reales)
        if (ambienteDemo() && !/\.(test|example|invalid)$/.test(email)) p.push("En demostración solo se aceptan correos ficticios (.test, .example o .invalid).");
        if (!(f.nombre ?? "").trim()) p.push("Falta el nombre.");
        if (!ROLES.includes(rol) || rol === "propietaria") p.push("Rol: administracion, caja, cocina, despacho o consulta (la cuenta de propietaria no se importa).");
        if (vistos.has(email)) p.push("Correo repetido en el archivo."); vistos.add(email);
        const dup = ex.has(email);
        if (!p.length && !dup) plan.push({ email, nombre: f.nombre.trim().slice(0, 120), rol });
        return { fila: i + 2, clave: email, problemas: p, accion: p.length ? "error" : dup ? "sin_cambios" : "crear", resumen: `${f.nombre} · ${rol}${dup ? " (ya existe: no se modifica)" : ""}` } as FilaPrevia;
      });
      return { previa, plan };
    },
    async aplicar(tx, actor, plan) {
      const temporales: { email: string; clave_temporal: string }[] = [];
      for (const u of plan as { email: string; nombre: string; rol: Rol }[]) {
        const clave = claveTemporal();
        await crearUsuario(tx, actor, { ...u, clave_temporal: clave });
        temporales.push({ email: u.email, clave_temporal: clave });
      }
      // las contraseñas temporales se muestran UNA vez a quien importa; no se guardan en el resultado de la importación
      return { usuarios_creados: temporales.length, _temporales: temporales };
    },
  },
};

const ALFABETO = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function claveTemporal() {
  let s = ""; for (let i = 0; i < 14; i++) s += ALFABETO[randomInt(ALFABETO.length)];
  return /\d/.test(s) ? s : `${s.slice(0, 13)}7`;
}

// ───────────────────────── API del módulo ─────────────────────────
export const TIPOS = Object.keys(SPECS) as TipoImportacion[];
export const descripcionTipos = () => TIPOS.map((t) => ({ tipo: t, titulo: SPECS[t].titulo, descripcion: SPECS[t].descripcion, permisos: SPECS[t].permisos, columnas: SPECS[t].columnas }));
export const especificacion = (t: string) => { const s = SPECS[t as TipoImportacion]; if (!s) throw falla("NO_ENCONTRADO", "Tipo de plantilla no válido."); return s; };
export const ejemplo = (t: string) => especificacion(t).ejemplo;

function exigirTodos(actor: Actor, s: Spec) { exigir(actor, "datos.importar"); for (const p of s.permisos) exigir(actor, p); }

/** Plantilla Excel: hoja «Instrucciones» y hoja «Datos» con listas desplegables y una fila de ejemplo ficticia. */
export function plantillaXlsx(tipo: string) {
  const s = especificacion(tipo);
  const demo = ambienteDemo();
  return libroXlsx([
    { nombre: "Instrucciones", encabezado: [[`Al Horno · Plantilla de ${s.titulo}`], [s.descripcion],
        ["Llena la hoja «Datos» desde la fila 2. No cambies los nombres de las columnas. Las filas que empiezan con # se ignoran."],
        [demo ? "Ambiente de DEMOSTRACIÓN: usa origen «demo». Los datos reales del negocio se cargan en el ambiente de la propietaria." : "Ambiente del negocio: usa origen «propietaria». Nada se guarda hasta que confirmes la vista previa."]],
      columnas: ["Columna", "Nombre", "Obligatoria", "Qué poner", "Valores permitidos"], anchoFijo: 34,
      filas: s.columnas.map((c) => [c.clave, c.titulo, c.requerida ? "Sí" : "No", c.ayuda, c.lista?.join(", ") ?? ""]) },
    { nombre: "Datos", columnas: s.columnas.map((c) => c.clave),
      // la fila de ejemplo (ficticia) solo en demostración: en el ambiente del negocio la hoja va vacía
      filas: demo ? s.ejemplo.map((f) => s.columnas.map((c) => f[c.clave] ?? "")) : [],
      validaciones: s.columnas.flatMap((c, i) => (c.lista ? [{ columna: i, lista: c.lista }] : [])) },
  ]);
}
export function plantillaCsv(tipo: string) {
  const s = especificacion(tipo);
  const fila = (f: Record<string, string>) => s.columnas.map((c) => { const v = f[c.clave] ?? ""; return /[;"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(";");
  // la fila de ejemplo solo en demostración; en el ambiente del negocio la plantilla va vacía (nada ficticio que se cuele)
  return `\ufeff${s.columnas.map((c) => c.clave).join(";")}\n${ambienteDemo() ? s.ejemplo.map(fila).join("\n") + "\n" : ""}`;
}

/** Convierte lo subido (CSV en texto o .xlsx en base64) a CSV canónico. */
export function normalizarCarga(d: { contenido?: unknown; xlsx_base64?: unknown }) {
  if (typeof d.xlsx_base64 === "string" && d.xlsx_base64) {
    if (d.xlsx_base64.length > 580_000) throw falla("VALIDACION", "Archivo demasiado grande (máximo 400 KB). Divide la carga en varios archivos.");
    try { return filasACsv(leerXlsx(Buffer.from(d.xlsx_base64, "base64"))); }
    catch (e) { if (e instanceof XlsxInvalido) throw falla("VALIDACION", e.message); throw falla("VALIDACION", "No se pudo leer el archivo Excel."); }
  }
  if (typeof d.contenido === "string") return d.contenido.replace(/^\ufeff/, "");
  throw falla("VALIDACION", "Adjunta un archivo CSV o Excel (.xlsx).");
}

export function huella(contenido: string) { return createHash("sha256").update(contenido.replace(/\r\n/g, "\n"), "utf8").digest("hex"); }

/** Lee las filas y aplica las reglas comunes: columnas, origen según el ambiente, límites. */
function leer(s: Spec, contenido: string) {
  if (contenido.length > 580_000) throw falla("VALIDACION", "Archivo demasiado grande (máximo 550 KB). Divide la carga en varios archivos.");
  const filas = leerCsv(contenido).filter((f) => Object.values(f).some((v) => v.trim() !== ""));
  if (!filas.length) throw falla("VALIDACION", "El archivo no tiene filas de datos.");
  if (filas.length > 2000) throw falla("VALIDACION", "Máximo 2000 filas por importación.");
  const faltan = s.columnas.filter((c) => c.requerida && !(c.clave in filas[0])).map((c) => c.clave);
  if (faltan.length) throw falla("VALIDACION", `Faltan columnas: ${faltan.join(", ")}. Descarga la plantilla para ver el formato.`);
  const origenes = new Set(filas.map((f) => (f.origen ?? "").trim().toLowerCase()));
  const generales: string[] = [];
  if (origenes.size > 1) generales.push("No se mezclan filas «demo» y «propietaria» en el mismo archivo.");
  const origen = [...origenes][0] as "demo" | "propietaria";
  if (!["demo", "propietaria"].includes(origen)) generales.push("La columna «origen» debe decir «demo» o «propietaria» en todas las filas.");
  else if (ambienteDemo() && origen !== "demo") generales.push("Este es un ambiente de DEMOSTRACIÓN: los datos reales de la propietaria se cargan en el ambiente del negocio, no aquí.");
  else if (!ambienteDemo() && origen !== "propietaria") generales.push("Datos de demostración (origen «demo») no se cargan como datos del negocio.");
  return { filas, origen, generales };
}

export async function vistaPrevia(actor: Actor, tipo: string, contenido: string) {
  const s = especificacion(tipo);
  exigirTodos(actor, s);
  const { filas, origen, generales } = leer(s, contenido);
  const sha = huella(contenido);
  const ya = await q1<{ en: Date }>("select en from importaciones where tipo=$1 and archivo_sha256=$2", [tipo, sha]);
  if (ya) generales.push(`Este mismo archivo ya se importó (${ya.en.toISOString().slice(0, 16).replace("T", " ")} UTC): no se repite.`);
  const { previa } = await s.preparar(filas, { actor });
  const cuenta = (a: FilaPrevia["accion"]) => previa.filter((x) => x.accion === a).length;
  return { tipo, origen, sha256: sha, filas: previa, generales, resumen: { total: previa.length, crear: cuenta("crear"), actualizar: cuenta("actualizar"), sin_cambios: cuenta("sin_cambios"), errores: cuenta("error") },
    puede_confirmar: !generales.length && !cuenta("error") && (cuenta("crear") + cuenta("actualizar")) > 0 };
}

/** Confirma: mismo archivo que la vista previa (huella), sin errores, todo o nada. */
export async function confirmar(tx: PoolClient, actor: Actor, tipo: string, contenido: string, sha256: string) {
  const s = especificacion(tipo);
  exigirTodos(actor, s);
  if (huella(contenido) !== sha256) throw falla("CONFLICTO", "El archivo cambió desde la vista previa: vuelve a revisarlo.");
  const { filas, origen, generales } = leer(s, contenido);
  await q("select pg_advisory_xact_lock(hashtext('ahp-importacion'))", [], tx);
  const ya = await q1("select 1 from importaciones where tipo=$1 and archivo_sha256=$2", [tipo, sha256], tx);
  if (ya) throw falla("CONFLICTO", "Este mismo archivo ya se importó.");
  if (generales.length) throw falla("VALIDACION", generales.join(" "));
  const { previa, plan } = await s.preparar(filas, { tx, actor });
  const errores = previa.filter((x) => x.accion === "error");
  if (errores.length) throw falla("VALIDACION", `Hay ${errores.length} fila(s) con errores: corrige el archivo y vuelve a cargarlo.`);
  const resultado = await s.aplicar(tx, actor, plan);
  const { _temporales, ...guardable } = resultado as { _temporales?: unknown };
  await q("insert into importaciones(tipo, origen, archivo_sha256, filas, resultado, usuario_id) values ($1,$2,$3,$4,$5,$6)", [tipo, origen, sha256, filas.length, JSON.stringify(guardable), actor.usuarioId], tx);
  await auditar(tx, actor, "datos.importar", "importacion", null, { tipo, origen, filas: filas.length, sha256, resultado: guardable });
  return { ...guardable, temporales: _temporales ?? null };
}

export async function historialImportaciones() {
  return q("select i.tipo, i.origen, i.filas, i.resultado, i.en, u.nombre usuario from importaciones i join usuarios u on u.id = i.usuario_id order by i.en desc limit 50");
}

/** Lista de verificación de lo que NO se importa por archivo y se configura en pantalla. */
export async function listaVerificacion() {
  const [cfg, fiscal, integ, pend] = await Promise.all([
    q1<{ valor: Record<string, unknown> }>("select valor from configuracion where clave='negocio'").catch(() => null),
    q1<{ n: string }>("select count(*) n from configuracion where clave='fiscal'").catch(() => null),
    q<{ canal: string; comision_pct: string | null }>("select canal, comision_pct from integraciones where canal in ('pedidosya','ubereats')"),
    q1<{ insumos_sin_costo: string; productos_sin_receta: string; recetas_borrador: string }>(`select
      (select count(*) from insumos where activo and costo_promedio is null) insumos_sin_costo,
      (select count(*) from productos p where p.activo and not exists (select 1 from recetas r join receta_versiones v on v.receta_id = r.id and v.estado = 'aprobada' where r.producto_id = p.id)) productos_sin_receta,
      (select count(*) from receta_versiones where estado = 'borrador') recetas_borrador`),
  ]);
  const bancos = (cfg?.valor?.bancos_aceptados as string[] | undefined) ?? [];
  return [
    { tema: "Formas de pago y bancos", estado: bancos.length ? "revisar" : "pendiente", detalle: bancos.length ? `Bancos aceptados: ${bancos.join(", ")}. Confirma que son las cuentas reales del negocio.` : "Carga los bancos donde se reciben transferencias.", enlace: "/configuracion", destino: "Configuración" },
    { tema: "Datos tributarios (RUC, establecimiento, punto de emisión)", estado: Number(fiscal?.n ?? 0) ? "revisar" : "pendiente", detalle: "Se verifican contra el RUC antes de activar facturación real. La firma electrónica real no se carga en esta fase.", enlace: "/facturacion", destino: "Facturación" },
    { tema: "Comisiones de plataformas", estado: integ.every((x) => x.comision_pct != null) ? "listo" : "pendiente", detalle: integ.map((x) => `${x.canal}: ${x.comision_pct == null ? "sin contrato" : `${x.comision_pct} %`}`).join(" · "), enlace: null, destino: null },
    { tema: "Costos de insumos", estado: Number(pend?.insumos_sin_costo ?? 0) ? "pendiente" : "listo", detalle: `${pend?.insumos_sin_costo ?? 0} insumo(s) activos sin costo.`, enlace: "/inventario", destino: "Inventario" },
    { tema: "Recetas aprobadas", estado: Number(pend?.productos_sin_receta ?? 0) ? "pendiente" : "listo", detalle: `${pend?.productos_sin_receta ?? 0} producto(s) sin receta aprobada · ${pend?.recetas_borrador ?? 0} borrador(es) por revisar.`, enlace: "/recetas", destino: "Recetas" },
    { tema: "Logo y fotos oficiales", estado: "pendiente", detalle: "Se incorporan cuando la propietaria los entregue y autorice su uso.", enlace: null, destino: null },
  ];
}

export const permisosImportacion = (actor: Actor) => TIPOS.filter((t) => puede(actor, "datos.importar") && SPECS[t].permisos.every((p) => puede(actor, p)));
