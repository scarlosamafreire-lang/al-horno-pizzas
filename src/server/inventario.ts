// Inventario por insumos con lotes FEFO, reservas atómicas y kardex inmutable.
// Invariantes: existencia ≥ 0, reservado ≤ existencia (CHECK en la base), una salida por (pedido, insumo, lote)
// gracias a clave_idempotencia en el kardex, y existencia = suma de lotes disponibles.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { r3, type Consumo } from "./recetas";
import type { Actor } from "./seguridad/permisos";

const fmt = (n: number) => r3(n).toFixed(3);

/** Reserva todos los insumos de un pedido o falla completo. SQL condicional: dos pedidos no reservan la misma unidad. */
export async function reservar(tx: Tx, pedidoId: string, consumo: Consumo, expiraEn: Date | null) {
  // orden estable por id: evita bloqueos mutuos entre pedidos concurrentes
  const ids = [...consumo.keys()].sort();
  for (const id of ids) {
    const cant = fmt(consumo.get(id)!);
    const r = await q1<{ id: string }>(
      `update insumos set reservado = reservado + $2::numeric where id = $1 and activo and existencia - reservado >= $2::numeric returning id`, [id, cant], tx);
    if (!r) {
      const i = await q1<{ nombre: string; unidad: string; disp: string }>("select nombre, unidad, existencia - reservado disp from insumos where id=$1", [id], tx);
      throw falla("STOCK", `Sin existencias suficientes de ${i?.nombre ?? "un insumo"}: disponible ${Number(i?.disp ?? 0)} ${i?.unidad ?? ""}, se necesitan ${Number(cant)}.`, { insumo_id: id });
    }
    // H-26: una fila ya vencida, liberada o consumida se REACTIVA con la cantidad nueva (antes se sumaba sobre la fila
    // inactiva: el consumo posterior no la encontraba y lo reservado quedaba inflado para siempre).
    await q(`insert into reservas(pedido_id, insumo_id, cantidad, expira_en) values ($1,$2,$3,$4)
             on conflict (pedido_id, insumo_id) do update set
               cantidad = case when reservas.estado = 'activa' then reservas.cantidad + excluded.cantidad else excluded.cantidad end,
               estado = 'activa', expira_en = excluded.expira_en, creada_en = case when reservas.estado = 'activa' then reservas.creada_en else now() end`, [pedidoId, id, cant, expiraEn], tx);
  }
}

/** Libera reservas activas (cancelación antes de producción o vencimiento). Devuelve cuántas liberó. */
export async function liberarReservas(tx: Tx, pedidoId: string, estadoFinal: "liberada" | "vencida" = "liberada") {
  const rs = await q<{ id: string; insumo_id: string; cantidad: string }>("select id, insumo_id, cantidad from reservas where pedido_id=$1 and estado='activa' order by insumo_id for update", [pedidoId], tx);
  for (const r of rs) {
    await q("update insumos set reservado = reservado - $2::numeric where id = $1", [r.insumo_id, r.cantidad], tx);
    await q("update reservas set estado=$2 where id=$1", [r.id, estadoFinal], tx);
  }
  return rs.length;
}

/**
 * Consume las reservas del pedido al emitir la comanda: salida FEFO por lotes vigentes, kardex por lote.
 * Idempotente: una reserva ya consumida no se vuelve a descontar.
 */
export async function consumirReservas(tx: Tx, pedidoId: string, usuarioId: string | null, revision: number | null = null) {
  const rs = await q<{ id: string; insumo_id: string; cantidad: string }>("select id, insumo_id, cantidad from reservas where pedido_id=$1 and estado='activa' order by insumo_id for update", [pedidoId], tx);
  let costoTotal = 0;
  for (const r of rs) {
    const ins = await q1<{ nombre: string; existencia: string }>("select nombre, existencia from insumos where id=$1 for update", [r.insumo_id], tx);
    let pendiente = Number(r.cantidad);
    const lotes = await q<{ id: string; disponible: string; costo_unitario: string }>(
      `select id, disponible, costo_unitario from lotes where insumo_id=$1 and disponible > 0 and (caduca_en is null or caduca_en >= current_date)
       order by caduca_en nulls last, recibido_en, id for update`, [r.insumo_id], tx);
    let existencia = Number(ins!.existencia);
    for (const l of lotes) {
      if (pendiente <= 0) break;
      const toma = r3(Math.min(pendiente, Number(l.disponible)));
      if (toma <= 0) continue;
      await q("update lotes set disponible = disponible - $2::numeric where id=$1", [l.id, fmt(toma)], tx);
      existencia = r3(existencia - toma);
      await q(`insert into kardex(insumo_id, lote_id, tipo, cantidad, costo_unitario, existencia_despues, pedido_id, motivo, usuario_id, clave_idempotencia)
               values ($1,$2,'consumo',$3,$4,$5,$6,$7,$8,$9)`,
        [r.insumo_id, l.id, fmt(-toma), l.costo_unitario, fmt(existencia), pedidoId, revision ? `Modificación del pedido (versión ${revision})` : "Comanda emitida", usuarioId,
          // la comanda original conserva su clave; cada modificación posterior consume con una clave propia de su versión
          revision ? `consumo:${pedidoId}:v${revision}:${r.insumo_id}:${l.id}` : `consumo:${pedidoId}:${r.insumo_id}:${l.id}`], tx);
      costoTotal += toma * Number(l.costo_unitario);
      pendiente = r3(pendiente - toma);
    }
    if (pendiente > 0) throw falla("STOCK", `No hay lotes vigentes suficientes de ${ins!.nombre} (faltan ${pendiente}). Revisa caducidades y registra la merma de lotes vencidos.`, { insumo_id: r.insumo_id });
    await q("update insumos set existencia = existencia - $2::numeric, reservado = reservado - $2::numeric where id=$1", [r.insumo_id, r.cantidad], tx);
    await q("update reservas set estado='consumida' where id=$1", [r.id], tx);
  }
  return { insumos: rs.length, costo_centavos: Math.round(costoTotal * 1e6) / 1e6 };
}

/** Entrada de mercadería a un lote nuevo (recepción de compra, ajuste de entrada o recuperación verificada). */
export async function entradaLote(tx: Tx, d: { insumo_id: string; cantidad: number; costo_unitario: number; codigo: string; caduca_en?: string | null; compra_id?: string | null; tipo: "compra" | "ajuste_entrada" | "recuperacion" | "inicial"; motivo: string; usuario_id: string | null; pedido_id?: string | null; clave?: string }) {
  if (!(d.cantidad > 0)) throw falla("VALIDACION", "La cantidad debe ser positiva.");
  if (!(d.costo_unitario >= 0)) throw falla("VALIDACION", "Costo no válido.");
  const ins = await q1<{ existencia: string; costo_promedio: string | null }>("select existencia, costo_promedio from insumos where id=$1 for update", [d.insumo_id], tx);
  if (!ins) throw falla("NO_ENCONTRADO", "Insumo no encontrado.");
  const lote = await q1<{ id: string }>(
    `insert into lotes(insumo_id, codigo, cantidad_inicial, disponible, costo_unitario, caduca_en, compra_id) values ($1,$2,$3,$3,$4,$5,$6) returning id`,
    [d.insumo_id, d.codigo.slice(0, 60), fmt(d.cantidad), d.costo_unitario, d.caduca_en ?? null, d.compra_id ?? null], tx);
  const exAntes = Number(ins.existencia), exDespues = r3(exAntes + d.cantidad);
  // costo promedio ponderado (las recuperaciones entran al costo original del consumo)
  const prom = ins.costo_promedio == null || exAntes <= 0 ? d.costo_unitario : (exAntes * Number(ins.costo_promedio) + d.cantidad * d.costo_unitario) / exDespues;
  await q("update insumos set existencia = $2::numeric, costo_promedio = $3 where id=$1", [d.insumo_id, fmt(exDespues), Math.round(prom * 1e6) / 1e6], tx);
  await q(`insert into kardex(insumo_id, lote_id, tipo, cantidad, costo_unitario, existencia_despues, pedido_id, motivo, usuario_id, clave_idempotencia) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [d.insumo_id, lote!.id, d.tipo, fmt(d.cantidad), d.costo_unitario, fmt(exDespues), d.pedido_id ?? null, d.motivo, d.usuario_id, d.clave ?? null], tx);
  return lote!.id;
}

/** Salida FEFO sin pedido (merma operativa, vencimiento o ajuste). Nunca toca lo reservado para pedidos. */
export async function salidaFefo(tx: Tx, d: { insumo_id: string; cantidad: number; tipo: "merma" | "ajuste_salida"; motivo: string; usuario_id: string | null; lote_id?: string | null; incluirVencidos?: boolean }) {
  if (!(d.cantidad > 0)) throw falla("VALIDACION", "La cantidad debe ser positiva.");
  const ins = await q1<{ nombre: string; existencia: string; reservado: string }>("select nombre, existencia, reservado from insumos where id=$1 for update", [d.insumo_id], tx);
  if (!ins) throw falla("NO_ENCONTRADO", "Insumo no encontrado.");
  if (Number(ins.existencia) - Number(ins.reservado) < d.cantidad) throw falla("STOCK", `No se puede descontar ${d.cantidad}: ${ins.nombre} tiene ${r3(Number(ins.existencia) - Number(ins.reservado))} libres (el resto está reservado para pedidos).`);
  const lotes = await q<{ id: string; disponible: string; costo_unitario: string }>(
    `select id, disponible, costo_unitario from lotes where insumo_id=$1 and disponible > 0 and ($2::uuid is null or id = $2)
     order by (caduca_en is not null and caduca_en < current_date) desc, caduca_en nulls last, recibido_en, id for update`, [d.insumo_id, d.lote_id ?? null], tx);
  let pendiente = d.cantidad, existencia = Number(ins.existencia), costo = 0;
  for (const l of lotes) {
    if (pendiente <= 0) break;
    const toma = r3(Math.min(pendiente, Number(l.disponible)));
    await q("update lotes set disponible = disponible - $2::numeric where id=$1", [l.id, fmt(toma)], tx);
    existencia = r3(existencia - toma);
    await q(`insert into kardex(insumo_id, lote_id, tipo, cantidad, costo_unitario, existencia_despues, motivo, usuario_id) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [d.insumo_id, l.id, d.tipo, fmt(-toma), l.costo_unitario, fmt(existencia), d.motivo, d.usuario_id], tx);
    costo += toma * Number(l.costo_unitario);
    pendiente = r3(pendiente - toma);
  }
  if (pendiente > 0) throw falla("STOCK", "Los lotes no cubren la cantidad indicada.");
  await q("update insumos set existencia = $2::numeric where id=$1", [d.insumo_id, fmt(existencia)], tx);
  return Math.round(costo * 1e6) / 1e6;
}

export async function registrarMerma(tx: Tx, actor: Actor, d: { insumo_id: string; cantidad: number; motivo: string; origen: "operativa" | "vencimiento"; lote_id?: string | null }) {
  exigir(actor, "inventario.mermas");
  if (!d.motivo || d.motivo.trim().length < 3) throw falla("VALIDACION", "Indica el motivo de la merma.");
  const costo = await salidaFefo(tx, { insumo_id: d.insumo_id, cantidad: d.cantidad, tipo: "merma", motivo: d.motivo.trim(), usuario_id: actor.usuarioId, lote_id: d.lote_id });
  await q("insert into mermas(insumo_id, cantidad, costo_centavos, origen, motivo, usuario_id) values ($1,$2,$3,$4,$5,$6)", [d.insumo_id, fmt(d.cantidad), costo, d.origen, d.motivo.trim(), actor.usuarioId], tx);
  await auditar(tx, actor, "inventario.merma", "insumo", d.insumo_id, { cantidad: d.cantidad, origen: d.origen, motivo: d.motivo });
  return costo;
}

export async function ajustarInventario(tx: Tx, actor: Actor, d: { insumo_id: string; cantidad: number; sentido: "entrada" | "salida"; motivo: string; costo_unitario?: number; caduca_en?: string | null }) {
  exigir(actor, "inventario.ajustar");
  if (!d.motivo || d.motivo.trim().length < 5) throw falla("VALIDACION", "Todo ajuste requiere un motivo (mínimo 5 caracteres).");
  if (d.sentido === "entrada") {
    const ins = await q1<{ costo_promedio: string | null }>("select costo_promedio from insumos where id=$1", [d.insumo_id], tx);
    const costo = d.costo_unitario ?? (ins?.costo_promedio != null ? Number(ins.costo_promedio) : null);
    if (costo == null) throw falla("VALIDACION", "El insumo no tiene costo: indica el costo unitario del ajuste.");
    await entradaLote(tx, { insumo_id: d.insumo_id, cantidad: d.cantidad, costo_unitario: costo, codigo: `AJ-${Date.now()}`, caduca_en: d.caduca_en, tipo: "ajuste_entrada", motivo: d.motivo.trim(), usuario_id: actor.usuarioId });
  } else {
    await salidaFefo(tx, { insumo_id: d.insumo_id, cantidad: d.cantidad, tipo: "ajuste_salida", motivo: d.motivo.trim(), usuario_id: actor.usuarioId });
  }
  await auditar(tx, actor, "inventario.ajuste", "insumo", d.insumo_id, { cantidad: d.cantidad, sentido: d.sentido, motivo: d.motivo });
}

/** Disponibilidad en unidades de cada combinación de menú, a partir de existencias libres y fórmulas aprobadas. */
export function unidadesPosibles(consumo: Consumo, libres: Map<string, number>): number {
  if (!consumo.size) return 0;
  let min = Infinity;
  for (const [id, c] of consumo) { if (c <= 0) continue; min = Math.min(min, Math.floor(((libres.get(id) ?? 0) + 1e-9) / c)); }
  return min === Infinity ? 0 : min;
}

export async function existenciasLibres(tx?: Tx) {
  const filas = await q<{ id: string; libre: string }>("select id, existencia - reservado libre from insumos where activo", [], tx);
  return new Map(filas.map((f) => [f.id, Number(f.libre)]));
}
