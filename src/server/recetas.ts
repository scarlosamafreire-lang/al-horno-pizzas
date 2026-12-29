// Fórmulas de producción: recetas versionadas de la propietaria (o su delegado autorizado).
// Una versión aprobada es inmutable (trigger en la base); los pedidos congelan la fórmula expandida a insumos.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import type { Actor } from "./seguridad/permisos";

export type Modalidad = "para_llevar" | "servir" | "retirar" | "domicilio";
export type Consumo = Map<string, number>; // insumo_id → cantidad en unidad base (3 decimales)

export const r3 = (n: number) => Math.round(n * 1000) / 1000;

type Componente = { insumo_id: string | null; subreceta_id: string | null; cantidad: string; merma_pct: string };
type VersionAprobada = { version_id: string; rendimiento: string; componentes: Componente[] };

/** Cache por operación: evita repetir consultas al expandir varios ítems del mismo pedido. */
export type CacheRecetas = Map<string, VersionAprobada | null>;

async function aprobadaDe(tx: Tx, recetaId: string, cache: CacheRecetas): Promise<VersionAprobada | null> {
  if (cache.has(recetaId)) return cache.get(recetaId)!;
  const v = await q1<{ id: string; rendimiento: string }>("select id, rendimiento from receta_versiones where receta_id = $1 and estado = 'aprobada'", [recetaId], tx);
  const res = v ? { version_id: v.id, rendimiento: v.rendimiento, componentes: await q<Componente>("select insumo_id, subreceta_id, cantidad, merma_pct from receta_componentes where version_id = $1", [v.id], tx) } : null;
  cache.set(recetaId, res);
  return res;
}

/**
 * Expande una versión a insumos. Cantidad bruta = neta / (1 − merma%) (merma estándar del componente).
 * Las subrecetas se prorratean por su rendimiento: usar 300 g de una salsa que rinde 1000 g consume 30 % de sus insumos.
 */
async function expandir(tx: Tx, v: VersionAprobada, factor: number, consumo: Consumo, versiones: Set<string>, cache: CacheRecetas, ruta: string[], faltantes: string[]) {
  versiones.add(v.version_id);
  for (const c of v.componentes) {
    const bruto = (Number(c.cantidad) / (1 - Number(c.merma_pct) / 100)) * factor;
    if (c.insumo_id) consumo.set(c.insumo_id, (consumo.get(c.insumo_id) ?? 0) + bruto);
    else if (c.subreceta_id) {
      if (ruta.includes(c.subreceta_id) || ruta.length > 6) throw falla("VALIDACION", "La fórmula contiene una subreceta circular o demasiado anidada.");
      const sub = await aprobadaDe(tx, c.subreceta_id, cache);
      if (!sub) { faltantes.push(`subreceta ${c.subreceta_id}`); continue; }
      await expandir(tx, sub, bruto / Number(sub.rendimiento), consumo, versiones, cache, [...ruta, c.subreceta_id], faltantes);
    }
  }
}

export type FormulaItem = { consumo: Consumo; versiones: string[]; faltantes: string[] };

/** Fórmula de una unidad de producto (con su tamaño, masa, extras y empaque según modalidad). */
export async function formulaUnidad(tx: Tx, p: { producto_id: string; tamano_id: string | null; masa_id: string | null; extras: string[]; modalidad: Modalidad }, cache: CacheRecetas = new Map()): Promise<FormulaItem> {
  const consumo: Consumo = new Map(), versiones = new Set<string>(), faltantes: string[] = [];
  const buscar = (sql: string, params: unknown[]) => q1<{ id: string }>(sql, params, tx);
  // servicio o cargo (domicilio, caja que se cobra aparte): se vende sin receta y no descuenta inventario
  const prod = await q1<{ sin_inventario: boolean }>("select sin_inventario from productos where id=$1", [p.producto_id], tx);
  if (prod?.sin_inventario) return { consumo, versiones: [], faltantes: [] };
  const principal = await buscar("select id from recetas where clase='producto' and producto_id=$1 and tamano_id is not distinct from $2", [p.producto_id, p.tamano_id]);
  const vp = principal && (await aprobadaDe(tx, principal.id, cache));
  if (!vp) faltantes.push("fórmula del producto"); else await expandir(tx, vp, 1, consumo, versiones, cache, [], faltantes);
  if (p.masa_id) {
    const rm = await buscar("select id from recetas where clase='masa' and masa_id=$1 and tamano_id=$2", [p.masa_id, p.tamano_id]);
    const vm = rm && (await aprobadaDe(tx, rm.id, cache));
    if (!vm) faltantes.push("fórmula de la masa"); else await expandir(tx, vm, 1, consumo, versiones, cache, [], faltantes);
  }
  for (const e of p.extras) {
    const re = await buscar("select id from recetas where clase='extra' and extra_id=$1 and tamano_id=$2", [e, p.tamano_id]);
    const ve = re && (await aprobadaDe(tx, re.id, cache));
    if (!ve) faltantes.push("fórmula de un extra"); else await expandir(tx, ve, 1, consumo, versiones, cache, [], faltantes);
  }
  if (p.tamano_id) { // empaque opcional según modalidad (servir en mesa puede no usar caja)
    const rq = await buscar("select id from recetas where clase='empaque' and tamano_id=$1 and modalidad=$2", [p.tamano_id, p.modalidad]);
    const vq = rq && (await aprobadaDe(tx, rq.id, cache));
    if (vq) await expandir(tx, vq, 1, consumo, versiones, cache, [], faltantes);
  }
  for (const [k, v] of consumo) consumo.set(k, r3(v));
  return { consumo, versiones: [...versiones], faltantes };
}

/** Costo estimado (centavos) con el costo promedio vigente; null si algún insumo no tiene costo cargado. */
export async function costoConsumo(tx: Tx, consumo: Consumo): Promise<number | null> {
  if (!consumo.size) return null;
  const filas = await q<{ id: string; costo_promedio: string | null }>("select id, costo_promedio from insumos where id = any($1)", [[...consumo.keys()]], tx);
  let total = 0;
  for (const [id, cant] of consumo) {
    const f = filas.find((x) => x.id === id);
    if (!f || f.costo_promedio == null) return null;
    total += Number(f.costo_promedio) * cant;
  }
  return Math.round(total * 1e6) / 1e6;
}

// ───────────── Gestión de recetas (solo propietaria o delegado autorizado) ─────────────

export type ComponenteEntrada = { insumo_id?: string | null; subreceta_id?: string | null; cantidad: number; merma_pct?: number };

export async function crearVersion(tx: Tx, actor: Actor, recetaId: string, datos: { componentes: ComponenteEntrada[]; rendimiento?: number; rendimiento_unidad?: string; notas?: string }) {
  exigir(actor, "recetas.gestionar");
  const receta = await q1<{ id: string; clase: string; nombre: string }>("select id, clase, nombre from recetas where id = $1 for update", [recetaId], tx);
  if (!receta) throw falla("NO_ENCONTRADO", "Receta no encontrada.");
  validarComponentes(datos.componentes, recetaId);
  if (receta.clase === "subreceta" && !(Number(datos.rendimiento) > 0)) throw falla("VALIDACION", "Una subreceta necesita rendimiento mayor que cero.");
  await q("delete from receta_componentes where version_id in (select id from receta_versiones where receta_id=$1 and estado='borrador')", [recetaId], tx);
  await q("delete from receta_versiones where receta_id=$1 and estado='borrador'", [recetaId], tx);
  const sig = await q1<{ n: number }>("select coalesce(max(version),0)+1 n from receta_versiones where receta_id=$1", [recetaId], tx);
  const v = await q1<{ id: string }>(
    "insert into receta_versiones(receta_id, version, rendimiento, rendimiento_unidad, notas, creado_por) values ($1,$2,$3,$4,$5,$6) returning id",
    [recetaId, sig!.n, datos.rendimiento ?? 1, datos.rendimiento_unidad ?? "und", (datos.notas ?? "").slice(0, 500), actor.usuarioId], tx);
  for (const c of datos.componentes) {
    await q("insert into receta_componentes(version_id, insumo_id, subreceta_id, cantidad, merma_pct) values ($1,$2,$3,$4,$5)",
      [v!.id, c.insumo_id ?? null, c.subreceta_id ?? null, r3(c.cantidad), c.merma_pct ?? 0], tx);
  }
  await auditar(tx, actor, "receta.version_borrador", "receta", recetaId, { version: sig!.n, componentes: datos.componentes.length });
  return { version_id: v!.id, version: sig!.n };
}

export function validarComponentes(comps: ComponenteEntrada[], recetaId?: string) {
  if (!Array.isArray(comps) || comps.length === 0) throw falla("VALIDACION", "La fórmula debe tener al menos un componente.");
  if (comps.length > 60) throw falla("VALIDACION", "Demasiados componentes.");
  const vistos = new Set<string>();
  for (const c of comps) {
    const origen = c.insumo_id ?? c.subreceta_id;
    if (!origen || (c.insumo_id && c.subreceta_id)) throw falla("VALIDACION", "Cada componente es un insumo o una subreceta.");
    if (recetaId && c.subreceta_id === recetaId) throw falla("VALIDACION", "Una receta no puede contenerse a sí misma.");
    if (!(Number.isFinite(c.cantidad) && c.cantidad > 0 && c.cantidad < 1_000_000)) throw falla("VALIDACION", "Las cantidades deben ser positivas.");
    const m = c.merma_pct ?? 0;
    if (!(m >= 0 && m < 100)) throw falla("VALIDACION", "La merma estándar va de 0 a 99 %.");
    if (vistos.has(origen)) throw falla("VALIDACION", "Hay componentes repetidos: súmalos en una sola línea.");
    vistos.add(origen);
  }
}

/** Aprueba el borrador: archiva la versión anterior. Los pedidos ya emitidos conservan su fórmula congelada. */
export async function aprobarVersion(tx: Tx, actor: Actor, versionId: string) {
  exigir(actor, "recetas.gestionar");
  const v = await q1<{ id: string; receta_id: string; estado: string; version: number }>("select * from receta_versiones where id = $1 for update", [versionId], tx);
  if (!v) throw falla("NO_ENCONTRADO", "Versión no encontrada.");
  if (v.estado !== "borrador") throw falla("ESTADO", "Solo se aprueba un borrador.");
  const n = await q1<{ n: string }>("select count(*) n from receta_componentes where version_id=$1", [versionId], tx);
  if (!Number(n?.n)) throw falla("VALIDACION", "La fórmula está incompleta: no tiene componentes.");
  // detectar ciclos con una expansión de prueba
  const comps = await q<{ subreceta_id: string | null }>("select subreceta_id from receta_componentes where version_id=$1 and subreceta_id is not null", [versionId], tx);
  for (const c of comps) await verificarSinCiclo(tx, c.subreceta_id!, [v.receta_id]);
  await q("update receta_versiones set estado='archivada' where receta_id=$1 and estado='aprobada'", [v.receta_id], tx);
  await q("update receta_versiones set estado='aprobada', aprobado_por=$2, aprobado_en=now() where id=$1", [versionId, actor.usuarioId], tx);
  await auditar(tx, actor, "receta.aprobar", "receta", v.receta_id, { version: v.version });
}

async function verificarSinCiclo(tx: Tx, recetaId: string, ruta: string[]) {
  if (ruta.includes(recetaId)) throw falla("VALIDACION", "La fórmula crea un ciclo entre subrecetas.");
  if (ruta.length > 6) throw falla("VALIDACION", "Subrecetas demasiado anidadas.");
  const subs = await q<{ subreceta_id: string }>(
    `select c.subreceta_id from receta_componentes c join receta_versiones v on v.id = c.version_id
     where v.receta_id = $1 and v.estado in ('aprobada','borrador') and c.subreceta_id is not null`, [recetaId], tx);
  for (const s of subs) await verificarSinCiclo(tx, s.subreceta_id, [...ruta, recetaId]);
}

export async function crearReceta(tx: Tx, actor: Actor, d: { nombre: string; clase: string; producto_id?: string | null; masa_id?: string | null; extra_id?: string | null; tamano_id?: string | null; modalidad?: string | null }) {
  exigir(actor, "recetas.gestionar");
  if (!d.nombre || d.nombre.trim().length < 2) throw falla("VALIDACION", "Nombre de receta requerido.");
  const r = await q1<{ id: string }>(
    "insert into recetas(nombre, clase, producto_id, masa_id, extra_id, tamano_id, modalidad) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [d.nombre.trim().slice(0, 120), d.clase, d.producto_id ?? null, d.masa_id ?? null, d.extra_id ?? null, d.tamano_id ?? null, d.modalidad ?? null], tx);
  await auditar(tx, actor, "receta.crear", "receta", r!.id, { clase: d.clase });
  return r!.id;
}
