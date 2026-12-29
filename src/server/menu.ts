// Catálogo: productos, precios por tamaño, extras y disponibilidad real (existencias libres ÷ fórmula aprobada).
import { q, q1, pool, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { existenciasLibres, unidadesPosibles } from "./inventario";
import { formulaUnidad, costoConsumo, type CacheRecetas } from "./recetas";
import type { Actor } from "./seguridad/permisos";

/** Tarifas de IVA vigentes que se pueden asignar a un producto (catálogo del SRI). */
export const IVA_VIGENTES = ["4", "0", "5", "8", "10", "6", "7"];

/** Pizzas primero (es una pizzería), luego combos, complementos y bebidas; dentro de cada tipo, el orden configurado. */
export const ORDEN_CATEGORIAS = "case c.tipo when 'pizza' then 0 when 'combo' then 1 when 'complemento' then 2 else 3 end, c.orden";

export async function catalogoConDisponibilidad(tx?: Tx) {
  const productos = await q<{ id: string; codigo: string; nombre: string; descripcion: string; categoria: string; categoria_tipo: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean; activo: boolean; iva_codigo: string; codigo_auxiliar: string | null; codigo_barras: string | null; unidad: string; mostrar_pos: boolean; sin_inventario: boolean; ingredientes_incluidos: number }>(
    `select p.id, p.codigo, p.nombre, p.descripcion, c.nombre categoria, c.tipo categoria_tipo, p.usa_tamano, p.usa_masa, p.admite_extras, p.activo, p.iva_codigo, p.codigo_auxiliar, p.codigo_barras, p.unidad, p.mostrar_pos, p.sin_inventario, p.ingredientes_incluidos
     from productos p join categorias c on c.id=p.categoria_id order by ${ORDEN_CATEGORIAS}, p.orden, p.nombre`, [], tx);
  const precios = await q<{ producto_id: string; tamano_id: string | null; precio_centavos: string }>("select producto_id, tamano_id, precio_centavos from precios", [], tx);
  const tamanos = await q<{ id: string; codigo: string; nombre: string; porciones: number }>("select * from tamanos order by orden", [], tx);
  const masas = await q<{ id: string; codigo: string; nombre: string; activa: boolean }>("select * from masas order by codigo", [], tx);
  const extras = await q<{ id: string; codigo: string; nombre: string; activo: boolean }>("select * from extras order by codigo", [], tx);
  const extraPrecios = await q<{ extra_id: string; tamano_id: string; precio_centavos: string }>("select * from extra_precios", [], tx);
  const libres = await existenciasLibres(tx);
  const masaDef = masas.find((m) => m.activa)?.id ?? null;
  const cache: CacheRecetas = new Map();
  const out = [];
  for (const p of productos) {
    const variantes = [];
    for (const pr of precios.filter((x) => x.producto_id === p.id)) {
      const f = await formulaUnidad(tx ?? pool(), { producto_id: p.id, tamano_id: pr.tamano_id, masa_id: p.usa_masa ? masaDef : null, extras: [], modalidad: "para_llevar" }, cache);
      const costo = f.faltantes.length ? null : await costoConsumo(tx ?? pool(), f.consumo);
      variantes.push({ tamano_id: pr.tamano_id, tamano: tamanos.find((t) => t.id === pr.tamano_id)?.nombre ?? "Único", precio_centavos: Number(pr.precio_centavos),
        formula_pendiente: f.faltantes.length > 0, disponibles: f.faltantes.length ? 0 : unidadesPosibles(f.consumo, libres), costo_centavos: costo == null ? null : Math.round(costo) });
    }
    variantes.sort((a, b) => tamanos.findIndex((t) => t.id === a.tamano_id) - tamanos.findIndex((t) => t.id === b.tamano_id));
    out.push({ ...p, variantes, disponible: p.activo && variantes.some((v) => v.disponibles > 0) });
  }
  return { productos: out, tamanos, masas, extras: extras.map((e) => ({ ...e, precios: extraPrecios.filter((x) => x.extra_id === e.id).map((x) => ({ tamano_id: x.tamano_id, precio_centavos: Number(x.precio_centavos) })) })) };
}

export async function guardarProducto(tx: Tx, actor: Actor, d: { id?: string; codigo: string; nombre: string; descripcion?: string; categoria_id: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean; activo: boolean; precios: { tamano_id: string | null; precio_centavos: number }[];
  codigo_auxiliar?: string | null; codigo_barras?: string | null; unidad?: string; iva_codigo?: string; mostrar_pos?: boolean; sin_inventario?: boolean; ingredientes_incluidos?: number }) {
  exigir(actor, "menu.gestionar");
  const codigo = d.codigo?.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,25}$/.test(codigo ?? "")) throw falla("VALIDACION", "Código: 2 a 25 letras, números o guiones.");
  if (!d.nombre?.trim()) throw falla("VALIDACION", "Nombre requerido.");
  if (!d.precios?.length) throw falla("VALIDACION", "Define al menos un precio.");
  for (const p of d.precios) if (!(Number.isInteger(p.precio_centavos) && p.precio_centavos > 0 && p.precio_centavos < 1_000_000)) throw falla("VALIDACION", "Precios en centavos, mayores que cero.");
  if (d.usa_tamano && d.precios.some((p) => !p.tamano_id)) throw falla("VALIDACION", "Con tamaños, cada precio indica su tamaño.");
  if (!d.usa_tamano && (d.precios.length !== 1 || d.precios[0].tamano_id)) throw falla("VALIDACION", "Sin tamaños, el producto tiene un único precio.");
  const aux = d.codigo_auxiliar?.trim() || null, barras = d.codigo_barras?.trim() || null, unidad = (d.unidad ?? "unidad").trim().toLowerCase() || "unidad";
  const iva = d.iva_codigo ?? "4";
  if (aux && aux.length > 40) throw falla("VALIDACION", "Código auxiliar: hasta 40 caracteres.");
  if (barras && !/^[0-9A-Za-z-]{4,40}$/.test(barras)) throw falla("VALIDACION", "Código de barras: 4 a 40 letras, números o guiones.");
  if (unidad.length > 30) throw falla("VALIDACION", "Unidad: hasta 30 caracteres.");
  if (!IVA_VIGENTES.includes(iva)) throw falla("VALIDACION", "Tarifa de IVA no vigente.");
  const incl = Number(d.ingredientes_incluidos ?? 0);
  if (!Number.isInteger(incl) || incl < 0 || incl > 4) throw falla("VALIDACION", "Ingredientes incluidos: de 0 a 4.");
  if (incl > 0 && !d.admite_extras) throw falla("VALIDACION", "Con ingredientes incluidos, el producto debe admitir extras.");
  for (const [col, v, nombre] of [["lower(codigo_auxiliar)", aux?.toLowerCase(), "código auxiliar"], ["codigo_barras", barras, "código de barras"]] as const) {
    if (!v) continue;
    const otro = await q1<{ nombre: string }>(`select nombre from productos where ${col} = $1 and id is distinct from $2`, [v, d.id ?? null], tx);
    if (otro) throw falla("CONFLICTO", `El ${nombre} ya lo usa «${otro.nombre}».`);
  }
  const vals = [codigo, d.nombre.trim().slice(0, 80), (d.descripcion ?? "").slice(0, 300), d.categoria_id, d.usa_tamano, d.usa_masa, d.admite_extras, d.activo, aux, barras, unidad, iva, d.mostrar_pos ?? true, d.sin_inventario ?? false, incl];
  const r = d.id ? await q1<{ id: string }>(`update productos set codigo=$2, nombre=$3, descripcion=$4, categoria_id=$5, usa_tamano=$6, usa_masa=$7, admite_extras=$8, activo=$9,
        codigo_auxiliar=$10, codigo_barras=$11, unidad=$12, iva_codigo=$13, mostrar_pos=$14, sin_inventario=$15, ingredientes_incluidos=$16 where id=$1 returning id`, [d.id, ...vals], tx)
    : await q1<{ id: string }>(`insert into productos(codigo, nombre, descripcion, categoria_id, usa_tamano, usa_masa, admite_extras, activo, codigo_auxiliar, codigo_barras, unidad, iva_codigo, mostrar_pos, sin_inventario, ingredientes_incluidos)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`, vals, tx);
  if (!r) throw falla("NO_ENCONTRADO", "Producto no encontrado.");
  const antes = await q<{ tamano_id: string | null; precio_centavos: string }>("select tamano_id, precio_centavos from precios where producto_id=$1", [r.id], tx);
  await q("delete from precios where producto_id=$1", [r.id], tx);
  for (const p of d.precios) await q("insert into precios(producto_id, tamano_id, precio_centavos) values ($1,$2,$3)", [r.id, p.tamano_id, p.precio_centavos], tx);
  await auditar(tx, actor, d.id ? "menu.producto_editar" : "menu.producto_crear", "producto", r.id, { precios_antes: antes, precios: d.precios, activo: d.activo, iva_codigo: iva, mostrar_pos: d.mostrar_pos ?? true, sin_inventario: d.sin_inventario ?? false });
  return r.id;
}
