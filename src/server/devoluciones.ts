// AHP-004 §4: devoluciones totales y parciales por producto, y reembolsos parciales.
// Reglas:
//  • Solo sobre pedidos ENTREGADOS (finalizados). Antes de la entrega se modifica o se cancela el pedido.
//  • Motivo obligatorio. Caja registra hasta el límite configurado; por encima, administración o la propietaria.
//  • El dinero devuelto nunca supera lo efectivamente cobrado (neto de reembolsos previos), ni el valor devuelto, ni lo
//    cobrado con cada pago (disparadores en la base). Sale del turno abierto, atribuido a usuario y turno.
//  • Una devolución comercial NO devuelve insumos al inventario: lo preparado queda como merma «devolucion» (su costo
//    ya está en el costo de venta). Solo una recuperación física verificada (p. ej. bebida sellada) reingresa stock.
//  • Fiscal (simulado en esta fase): factura a comprador identificado → nota de crédito parcial o total; factura a
//    consumidor final → movimiento interno (la normativa no admite nota de crédito); sin factura → sin comprobante;
//    plataforma → la plataforma reembolsa y se refleja en su liquidación.
import type { PoolClient } from "pg";
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { leerConfig } from "./config";
import { bloquearPedido, evento } from "./pedidos";
import { entradaLote } from "./inventario";
import { repartir } from "./finanzas";
import { crearNotaCreditoParcial, type LineaNc } from "./fiscal/emision";
import { r3 } from "./recetas";
import { puede, type Actor } from "./seguridad/permisos";

export type EntradaDevolucion = {
  lineas: { item_id: string; cantidad: number }[] | "total";
  motivo: string;
  destino_insumos?: "merma" | "recuperado";
  reembolso?: { metodo: "efectivo" | "transferencia" | "tarjeta"; monto_centavos: number; referencia?: string | null } | null;
  sin_reembolso_motivo?: string | null;
  clave_idempotencia?: string | null;
};

type Item = { id: string; descripcion: string; cantidad: number; total_centavos: string; iva_codigo: string; codigo: string; extras: { nombre: string }[]; formula: { insumo_id: string; cantidad: number }[]; devuelto: number };

/** Lo que aún se puede devolver de un pedido: por línea (unidades y valor neto de descuento) y el dinero reembolsable. */
export async function devolvible(pedidoId: string, tx?: Tx) {
  const p = await q1<{ total_centavos: string; descuento_centavos: string; envio_centavos: string; estado: string; canal: string }>("select total_centavos, descuento_centavos, envio_centavos, estado, canal from pedidos where id=$1", [pedidoId], tx);
  if (!p) throw falla("NO_ENCONTRADO", "Pedido no encontrado.");
  const items = await q<Item>(
    `select i.id, i.descripcion, i.cantidad, i.total_centavos, i.iva_codigo, pr.codigo, i.extras, i.formula,
            coalesce((select sum(di.cantidad) from devolucion_items di where di.pedido_item_id = i.id), 0)::int devuelto
     from pedido_items i join productos pr on pr.id = i.producto_id where i.pedido_id=$1 order by i.id`, [pedidoId], tx);
  // el descuento del pedido se reparte entre las líneas igual que en la factura
  const desc = repartir(Number(p.descuento_centavos), items.map((i) => Number(i.total_centavos)));
  const s = await q1<{ cobrado: string; devuelto: string }>("select cobrado_neto_centavos cobrado, devuelto_centavos devuelto from pedido_saldos where pedido_id=$1", [pedidoId], tx);
  return {
    pedido: p,
    lineas: items.map((i, k) => ({ ...i, descuento_centavos: desc[k], neto_centavos: Number(i.total_centavos) - desc[k], disponible: i.cantidad - i.devuelto })),
    cobrado_neto_centavos: Number(s?.cobrado ?? 0),
    devuelto_centavos: Number(s?.devuelto ?? 0),
  };
}

export async function registrarDevolucion(tx: PoolClient, actor: Actor, pedidoId: string, d: EntradaDevolucion) {
  exigir(actor, "devoluciones.registrar");
  if (d.clave_idempotencia) {
    const ya = await q1<{ id: string; numero: number }>("select id, numero from devoluciones where clave_idempotencia=$1", [d.clave_idempotencia], tx);
    if (ya) return { id: ya.id, numero: ya.numero, duplicado: true, valor_centavos: 0, reembolso_centavos: 0, comprobante_id: null as string | null, tratamiento_fiscal: "", advertencias: ["Solicitud repetida: no se duplicó la devolución."] };
  }
  const motivo = (d.motivo ?? "").trim();
  if (motivo.length < 5) throw falla("VALIDACION", "El motivo de la devolución es obligatorio (mínimo 5 caracteres).");
  const p = await bloquearPedido(tx, pedidoId);
  if (p.estado !== "finalizado") throw falla("ESTADO", "Solo se registra devolución de un pedido entregado. Antes de la entrega, modifica o cancela el pedido.");
  const externo = p.canal === "pedidosya" || p.canal === "ubereats";
  const info = await devolvible(pedidoId, tx);

  // ── líneas y valor ──
  const total = d.lineas === "total";
  const pedidas = total ? info.lineas.filter((l) => l.disponible > 0).map((l) => ({ item_id: l.id, cantidad: l.disponible })) : d.lineas as { item_id: string; cantidad: number }[];
  if (!Array.isArray(pedidas) || !pedidas.length) throw falla("VALIDACION", total ? "Este pedido ya fue devuelto por completo." : "Elige qué productos se devuelven.");
  const vistos = new Set<string>();
  const sel = pedidas.map((x) => {
    const l = info.lineas.find((y) => y.id === x.item_id);
    if (!l) throw falla("VALIDACION", "Una línea no pertenece a este pedido.");
    if (vistos.has(l.id)) throw falla("VALIDACION", "Una línea aparece dos veces.");
    vistos.add(l.id);
    const c = Number(x.cantidad);
    if (!Number.isInteger(c) || c < 1) throw falla("VALIDACION", "Cantidad devuelta no válida.");
    if (c > l.disponible) throw falla("VALIDACION", `${l.descripcion}: se pueden devolver como máximo ${l.disponible}.`);
    return { l, cantidad: c, valor: Math.round((l.neto_centavos * c) / l.cantidad) };
  });
  // es «total» si con esto queda todo devuelto; entonces incluye el envío y cierra exactamente el total del pedido
  const quedaTodo = info.lineas.every((l) => l.disponible === (sel.find((s) => s.l.id === l.id)?.cantidad ?? 0));
  const envio = quedaTodo ? Number(info.pedido.envio_centavos) : 0;
  let valor = sel.reduce((s, x) => s + x.valor, 0) + envio;
  if (quedaTodo) valor = Number(info.pedido.total_centavos) - info.devuelto_centavos;
  if (valor < 0) valor = 0;

  // ── autorización por rol ──
  const cfg = await leerConfig(tx);
  if (valor > cfg.devolucion_limite_caja_centavos && !puede(actor, "devoluciones.autorizar"))
    throw falla("PROHIBIDO", `Una devolución de más de $${(cfg.devolucion_limite_caja_centavos / 100).toFixed(2)} la autoriza administración o la propietaria.`);

  // ── dinero ──
  const advertencias: string[] = [];
  const r = d.reembolso && Number(d.reembolso.monto_centavos) > 0 ? d.reembolso : null;
  if (externo && r) throw falla("VALIDACION", "En pedidos de plataforma el reembolso al cliente lo hace la plataforma; aquí solo se registra la devolución.");
  const monto = r ? Math.round(Number(r.monto_centavos)) : 0;
  if (r && !["efectivo", "transferencia", "tarjeta"].includes(r.metodo)) throw falla("VALIDACION", "Forma de reembolso no válida.");
  if (monto > valor) throw falla("VALIDACION", `El reembolso no puede superar el valor devuelto ($${(valor / 100).toFixed(2)}).`);
  if (monto > info.cobrado_neto_centavos) throw falla("VALIDACION", `El reembolso no puede superar lo cobrado y aún no devuelto ($${(info.cobrado_neto_centavos / 100).toFixed(2)}).`);
  const sinMotivo = (d.sin_reembolso_motivo ?? "").trim();
  if (monto < valor && !externo && sinMotivo.length < 4) throw falla("VALIDACION", "Si se devuelve menos dinero que el valor de lo devuelto, explica por qué (reposición, saldo a favor…).");
  if (r && r.metodo !== "efectivo" && !(r.referencia ?? "").trim()) throw falla("VALIDACION", "Indica la referencia de la transferencia o de la anulación con tarjeta.");
  let turnoId: string | null = null;
  if (monto > 0) {
    const t = await q1<{ id: string }>("select id from turnos_caja where estado='abierto'", [], tx);
    if (!t) throw falla("ESTADO", "No hay turno de caja abierto: el reembolso se registra en un turno.");
    turnoId = t.id;
  }

  // ── fiscal ──
  const factura = await q1<{ id: string; estado: string; simulado: boolean; comprador: { consumidorFinal: boolean } }>(
    "select id, estado, simulado, comprador from comprobantes where pedido_id=$1 and cod_doc='01' and estado not in ('devuelto','no_autorizado','anulado_nc')", [pedidoId], tx);
  let tratamiento: "sin_comprobante" | "nota_credito" | "interno_consumidor_final" | "plataforma" = externo ? "plataforma" : "sin_comprobante";
  let comprobanteId: string | null = null;
  if (factura && !externo) {
    if (factura.comprador?.consumidorFinal) { tratamiento = "interno_consumidor_final"; advertencias.push("Factura a consumidor final: la normativa no admite nota de crédito; la devolución queda como movimiento interno de caja."); }
    else if (factura.estado === "autorizado" || factura.estado === "autorizado_simulado") {
      const lineasNc: LineaNc[] = sel.map((x) => ({ codigo: x.l.codigo, descripcion: [x.l.descripcion, ...(x.l.extras ?? []).map((e) => `+${e.nombre}`)].join(" "), cantidad: x.cantidad,
        bruto_centavos: Math.round((Number(x.l.total_centavos) * x.cantidad) / x.l.cantidad), descuento_centavos: Math.round((x.l.descuento_centavos * x.cantidad) / x.l.cantidad), iva_codigo: x.l.iva_codigo }));
      const nc = await crearNotaCreditoParcial(tx, actor, factura.id, `Devolución: ${motivo}`, lineasNc, envio);
      comprobanteId = nc.id; tratamiento = "nota_credito";
    } else advertencias.push("La factura del pedido aún no está autorizada: la nota de crédito se emitirá cuando lo esté.");
  }

  // ── registro ──
  const dev = await q1<{ id: string; numero: number }>(
    `insert into devoluciones(pedido_id, tipo, motivo, destino_insumos, valor_centavos, reembolso_centavos, sin_reembolso_motivo, comprobante_id, tratamiento_fiscal, creado_por, turno_id, clave_idempotencia)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id, numero`,
    [pedidoId, quedaTodo && !info.devuelto_centavos ? "total" : "parcial", motivo.slice(0, 300), d.destino_insumos === "recuperado" ? "recuperado" : "merma", valor, monto,
      monto < valor ? (sinMotivo || (externo ? "Reembolso a cargo de la plataforma" : null)) : null, comprobanteId, tratamiento, actor.usuarioId, turnoId, d.clave_idempotencia ?? null], tx);
  for (const x of sel) await q("insert into devolucion_items(devolucion_id, pedido_item_id, cantidad, valor_centavos) values ($1,$2,$3,$4)", [dev!.id, x.l.id, x.cantidad, x.valor], tx);

  // ── reembolso repartido entre los pagos (primero los del mismo método, luego los más grandes) ──
  if (monto > 0) {
    const pagos = await q<{ id: string; metodo: string; monto: string; reembolsado: string }>(
      `select pg.id, pg.metodo, pg.monto_centavos monto, coalesce((select sum(r.monto_centavos) from reembolsos r where r.pago_id = pg.id), 0) reembolsado
       from pagos pg where pg.pedido_id=$1 and pg.estado='confirmado' order by (pg.metodo = $2) desc, pg.monto_centavos desc, pg.id for update`, [pedidoId, r!.metodo], tx);
    let falta = monto;
    for (const pg of pagos) {
      if (falta <= 0) break;
      const libre = Number(pg.monto) - Number(pg.reembolsado);
      const toma = Math.min(libre, falta);
      if (toma <= 0) continue;
      await q(`insert into reembolsos(pago_id, pedido_id, devolucion_id, metodo, monto_centavos, referencia, motivo, turno_id, usuario_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [pg.id, pedidoId, dev!.id, r!.metodo, toma, r!.referencia?.trim().slice(0, 40) || null, `Devolución #${dev!.numero}: ${motivo}`.slice(0, 200), turnoId, actor.usuarioId], tx);
      falta -= toma;
    }
    if (falta > 0) throw falla("VALIDACION", "Los pagos del pedido no cubren ese reembolso.");
    await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, pedido_id, usuario_id) values ($1,'reembolso',$2,$3,$4,$5,$6)",
      [turnoId, r!.metodo, monto, `Devolución #${dev!.numero} del pedido #${p.numero}: ${motivo}`.slice(0, 200), pedidoId, actor.usuarioId], tx);
    const s = await q1<{ cobrado: string }>("select cobrado_neto_centavos cobrado from pedido_saldos where pedido_id=$1", [pedidoId], tx);
    if (Number(s!.cobrado) === 0) await q("update pedidos set estado_pago='reembolsado' where id=$1", [pedidoId], tx);
  }

  // ── insumos de lo devuelto ──
  const consumo = new Map<string, number>();
  for (const x of sel) for (const f of x.l.formula) consumo.set(f.insumo_id, r3((consumo.get(f.insumo_id) ?? 0) + (Number(f.cantidad) * x.cantidad) / x.l.cantidad));
  let costoInsumos = 0;
  if (d.destino_insumos === "recuperado") exigir(actor, "inventario.ajustar");
  for (const [insumoId, cant] of consumo) {
    if (cant <= 0) continue;
    const k = await q1<{ c: string | null; neto: string }>(
      `select sum(-cantidad * costo_unitario) filter (where tipo='consumo') / nullif(-sum(cantidad) filter (where tipo='consumo'), 0) c,
              coalesce(-sum(cantidad) filter (where tipo='consumo'), 0) - coalesce(sum(cantidad) filter (where tipo='recuperacion'), 0) neto
       from kardex where pedido_id=$1 and insumo_id=$2`, [pedidoId, insumoId], tx);
    const unit = k?.c == null ? null : Number(k.c);
    const costo = unit == null ? null : Math.round(unit * cant * 1e6) / 1e6;
    costoInsumos += costo ?? 0;
    if (d.destino_insumos === "recuperado") {
      const rec = Math.min(cant, Number(k?.neto ?? 0));
      if (rec > 0) await entradaLote(tx, { insumo_id: insumoId, cantidad: r3(rec), costo_unitario: unit ?? 0, codigo: `DEV-${dev!.numero}-${insumoId.slice(0, 8)}`, tipo: "recuperacion",
        motivo: `Devolución #${dev!.numero} (pedido #${p.numero}), recuperación física verificada: ${motivo}`.slice(0, 200), usuario_id: actor.usuarioId, pedido_id: pedidoId });
    } else {
      await q("insert into mermas(insumo_id, cantidad, costo_centavos, origen, motivo, pedido_id, usuario_id) values ($1,$2,$3,'devolucion',$4,$5,$6)",
        [insumoId, r3(cant).toFixed(3), costo, `Devolución #${dev!.numero} del pedido #${p.numero}: ${motivo}`.slice(0, 200), pedidoId, actor.usuarioId], tx);
    }
  }

  await evento(tx, pedidoId, "devolucion", actor, null, null,
    `Devolución #${dev!.numero} (${sel.map((x) => `${x.cantidad}× ${x.l.descripcion}`).join(", ")}) por $${(valor / 100).toFixed(2)}${monto ? ` · reembolso ${r!.metodo} $${(monto / 100).toFixed(2)}` : " · sin reembolso"} · ${motivo}`);
  await auditar(tx, actor, "pedido.devolucion", "devolucion", dev!.id, { pedido_id: pedidoId, valor, reembolso: monto, metodo: r?.metodo ?? null, tratamiento, destino_insumos: d.destino_insumos ?? "merma", costo_insumos: Math.round(costoInsumos) });
  return { id: dev!.id, numero: dev!.numero, duplicado: false, valor_centavos: valor, reembolso_centavos: monto, comprobante_id: comprobanteId, tratamiento_fiscal: tratamiento, advertencias };
}

/**
 * Devolución del SALDO A FAVOR que deja una modificación que bajó el total de un pedido ya pagado (no hay productos
 * devueltos: el pedido cambió antes de entregarse). Mismos topes y atribución a usuario y turno.
 */
export async function reembolsarSaldo(tx: Tx, actor: Actor, pedidoId: string, d: { metodo: "efectivo" | "transferencia" | "tarjeta"; monto_centavos: number; referencia?: string | null; clave_idempotencia?: string | null }) {
  exigir(actor, "caja.reembolsar");
  if (d.clave_idempotencia) {
    const ya = await q1<{ id: string }>("select id from reembolsos where clave_idempotencia=$1", [d.clave_idempotencia], tx);
    if (ya) return { duplicado: true, monto_centavos: 0 };
  }
  const p = await bloquearPedido(tx, pedidoId);
  const s = await q1<{ cobrado: string }>("select cobrado_neto_centavos cobrado from pedido_saldos where pedido_id=$1", [pedidoId], tx);
  const aFavor = Number(s?.cobrado ?? 0) - Number(p.total_centavos);
  const monto = Math.round(Number(d.monto_centavos));
  if (aFavor <= 0) throw falla("ESTADO", "El pedido no tiene saldo a favor del cliente.");
  if (!(monto > 0 && monto <= aFavor)) throw falla("VALIDACION", `El reembolso debe estar entre $0.01 y el saldo a favor ($${(aFavor / 100).toFixed(2)}).`);
  if (d.metodo !== "efectivo" && !(d.referencia ?? "").trim()) throw falla("VALIDACION", "Indica la referencia de la transferencia o de la anulación con tarjeta.");
  const t = await q1<{ id: string }>("select id from turnos_caja where estado='abierto'", [], tx);
  if (!t) throw falla("ESTADO", "No hay turno de caja abierto.");
  const pagos = await q<{ id: string; monto: string; reembolsado: string }>(
    `select pg.id, pg.monto_centavos monto, coalesce((select sum(r.monto_centavos) from reembolsos r where r.pago_id = pg.id), 0) reembolsado
     from pagos pg where pg.pedido_id=$1 and pg.estado='confirmado' order by (pg.metodo = $2) desc, pg.monto_centavos desc, pg.id for update`, [pedidoId, d.metodo], tx);
  let falta = monto, primero = true;
  for (const pg of pagos) {
    const toma = Math.min(Number(pg.monto) - Number(pg.reembolsado), falta);
    if (toma <= 0) continue;
    await q(`insert into reembolsos(pago_id, pedido_id, metodo, monto_centavos, referencia, motivo, turno_id, usuario_id, clave_idempotencia) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [pg.id, pedidoId, d.metodo, toma, d.referencia?.trim().slice(0, 40) || null, `Saldo a favor por modificación del pedido #${p.numero}`, t.id, actor.usuarioId, primero ? d.clave_idempotencia ?? null : null], tx);
    primero = false; falta -= toma;
    if (!falta) break;
  }
  await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, pedido_id, usuario_id) values ($1,'reembolso',$2,$3,$4,$5,$6)",
    [t.id, d.metodo, monto, `Saldo a favor del pedido #${p.numero} (modificación)`, pedidoId, actor.usuarioId], tx);
  await q("update pedidos set version=version+1 where id=$1", [pedidoId], tx);
  await evento(tx, pedidoId, "reembolso", actor, null, null, `Saldo a favor devuelto: ${d.metodo} $${(monto / 100).toFixed(2)}`);
  await auditar(tx, actor, "caja.reembolso_saldo", "pedido", pedidoId, { metodo: d.metodo, monto });
  return { duplicado: false, monto_centavos: monto };
}

export async function devolucionesPedido(pedidoId: string, tx?: Tx) {
  return q(`select d.numero, d.tipo, d.motivo, d.destino_insumos, d.valor_centavos, d.reembolso_centavos, d.sin_reembolso_motivo, d.tratamiento_fiscal, d.creado_en, u.nombre usuario,
                   (select json_agg(json_build_object('descripcion', i.descripcion, 'cantidad', di.cantidad, 'valor_centavos', di.valor_centavos)) from devolucion_items di join pedido_items i on i.id = di.pedido_item_id where di.devolucion_id = d.id) lineas
            from devoluciones d join usuarios u on u.id = d.creado_por where d.pedido_id=$1 order by d.numero`, [pedidoId], tx);
}
