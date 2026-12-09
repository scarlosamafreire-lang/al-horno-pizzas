// Caja por turno, cobros y verificación de transferencias.
// Regla central (AHP-001): una imagen de comprobante NUNCA confirma un pago. Caja confirma una transferencia solo
// con banco, referencia única, fecha y monto exacto verificados en el banco; la referencia no puede reutilizarse.
import type { PoolClient } from "pg";
import { q, q1, type Tx } from "./db";
import { falla, ErrorDominio } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { leerConfig } from "./config";
import { bloquearPedido, emitirComanda, evento } from "./pedidos";
import { encolarCaja } from "./impresion";
import type { Actor } from "./seguridad/permisos";

export async function turnoAbierto(tx?: Tx) {
  return q1<{ id: string; numero: number; abierto_en: Date; fondo_inicial_centavos: string; abierto_por: string }>("select * from turnos_caja where estado='abierto'", [], tx);
}

async function exigirTurno(tx: Tx) {
  const t = await turnoAbierto(tx);
  if (!t) throw falla("ESTADO", "No hay turno de caja abierto. Abre el turno para registrar cobros.");
  return t;
}

export async function abrirTurno(tx: Tx, actor: Actor, fondoCentavos: number) {
  exigir(actor, "caja.turno");
  if (!Number.isInteger(fondoCentavos) || fondoCentavos < 0 || fondoCentavos > 1_000_000) throw falla("VALIDACION", "Fondo inicial no válido.");
  const t = await q1<{ id: string; numero: number }>("insert into turnos_caja(abierto_por, fondo_inicial_centavos) values ($1,$2) returning id, numero", [actor.usuarioId, fondoCentavos], tx);
  await auditar(tx, actor, "caja.abrir_turno", "turno", t!.id, { fondo: fondoCentavos });
  return t!;
}

async function recalcularPago(tx: Tx, pedidoId: string, total: number) {
  const s = await q1<{ pagado: string }>("select coalesce((select cobrado_neto_centavos from pedido_saldos where pedido_id=$1),0) pagado", [pedidoId], tx);
  const pagado = Number(s?.pagado ?? 0);
  if (pagado >= total) await q("update pedidos set estado_pago='pagado', version=version+1 where id=$1", [pedidoId], tx);
  return pagado;
}

/** Cobro presencial (efectivo, tarjeta o transferencia verificada en el momento). */
export async function cobrar(tx: Tx, actor: Actor, pedidoId: string, d: { metodo: "efectivo" | "tarjeta" | "transferencia"; monto_centavos: number; recibido_centavos?: number; banco?: string; referencia?: string; fecha_abono?: string; clave_idempotencia?: string }) {
  exigir(actor, "pos.vender");
  if (d.clave_idempotencia) {
    const ya = await q1<{ id: string }>("select id from pagos where clave_idempotencia=$1", [d.clave_idempotencia], tx);
    if (ya) return { pago_id: ya.id, duplicado: true, cambio_centavos: 0 };
  }
  const turno = await exigirTurno(tx);
  const p = await bloquearPedido(tx, pedidoId);
  if (["pedidosya", "ubereats"].includes(p.canal)) throw falla("VALIDACION", "Los pedidos de plataforma los cobra la plataforma; se concilian en la liquidación.");
  if (p.estado === "cancelado") throw falla("ESTADO", "Pedido cancelado.");
  if (["pagado", "sin_cobro", "reembolsado"].includes(p.estado_pago)) throw falla("ESTADO", "El pedido no tiene saldo pendiente.");
  const s = await q1<{ pagado: string }>("select coalesce((select cobrado_neto_centavos from pedido_saldos where pedido_id=$1),0) pagado", [pedidoId], tx);
  const saldo = Number(p.total_centavos) - Number(s?.pagado ?? 0);
  const monto = Math.round(d.monto_centavos);
  if (!(monto > 0 && monto <= saldo)) throw falla("VALIDACION", `El monto debe estar entre $0.01 y el saldo pendiente ($${(saldo / 100).toFixed(2)}).`);
  let cambio = 0;
  if (d.metodo === "efectivo") {
    const recibido = Math.round(d.recibido_centavos ?? monto);
    if (recibido < monto) throw falla("VALIDACION", "El efectivo recibido no cubre el monto.");
    cambio = recibido - monto;
  }
  if (d.metodo === "transferencia") validarDatosBancarios(d, await leerConfig(tx));
  const pago = await q1<{ id: string }>(
    `insert into pagos(pedido_id, metodo, monto_centavos, recibido_centavos, estado, banco, referencia_bancaria, fecha_abono, verificado_por, verificado_en, turno_id, clave_idempotencia)
     values ($1,$2,$3,$4,'confirmado',$5,$6,$7,$8,now(),$9,$10) returning id`,
    [pedidoId, d.metodo, monto, d.metodo === "efectivo" ? monto + cambio : null, d.banco ?? null, d.referencia?.trim().toUpperCase() ?? null, d.fecha_abono ?? null, actor.usuarioId, turno.id, d.clave_idempotencia ?? null], tx);
  await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, pedido_id, pago_id, usuario_id) values ($1,'venta',$2,$3,$4,$5,$6,$7)",
    [turno.id, d.metodo, monto, `Pedido #${p.numero}`, pedidoId, pago!.id, actor.usuarioId], tx);
  await recalcularPago(tx, pedidoId, Number(p.total_centavos));
  await evento(tx, pedidoId, "pago", actor, null, null, `${d.metodo} $${(monto / 100).toFixed(2)}${cambio ? ` · cambio $${(cambio / 100).toFixed(2)}` : ""}`);
  await auditar(tx, actor, "caja.cobro", "pedido", pedidoId, { metodo: d.metodo, monto, pago_id: pago!.id });
  return { pago_id: pago!.id, duplicado: false, cambio_centavos: cambio };
}

function validarDatosBancarios(d: { banco?: string; referencia?: string; fecha_abono?: string }, cfg: Awaited<ReturnType<typeof leerConfig>>) {
  if (!d.banco || !cfg.bancos_aceptados.includes(d.banco)) throw falla("VALIDACION", "Selecciona el banco donde se verificó el abono.");
  const ref = d.referencia?.trim() ?? "";
  if (!/^[A-Za-z0-9-]{4,40}$/.test(ref)) throw falla("VALIDACION", "La referencia bancaria debe tener de 4 a 40 letras, dígitos o guiones.");
  if (!d.fecha_abono || !/^\d{4}-\d{2}-\d{2}$/.test(d.fecha_abono)) throw falla("VALIDACION", "Fecha del abono requerida.");
  const f = new Date(`${d.fecha_abono}T12:00:00-05:00`), hoy = new Date();
  if (f.getTime() > hoy.getTime() + 86_400_000) throw falla("VALIDACION", "La fecha del abono no puede ser futura.");
  if (hoy.getTime() - f.getTime() > 7 * 86_400_000) throw falla("VALIDACION", "Abono con más de 7 días: requiere conciliación manual por administración.");
}

/** El bot registra que el cliente dice haber transferido (con o sin imagen). NO confirma nada. */
export async function avisoTransferencia(tx: Tx, actor: Actor, pedidoId: string, conImagen: boolean) {
  const p = await bloquearPedido(tx, pedidoId);
  if (p.canal !== "whatsapp" || !["pendiente", "por_verificar"].includes(p.estado_pago)) return false;
  await q("update pedidos set estado_pago='por_verificar', version=version+1 where id=$1", [pedidoId], tx);
  await evento(tx, pedidoId, "aviso_transferencia", actor, null, null, conImagen ? "Cliente envió imagen de comprobante: pendiente de verificación bancaria real." : "Cliente avisa transferencia: pendiente de verificación bancaria.");
  return true;
}

/**
 * Caja verifica el abono REAL en el banco: banco aceptado, referencia única, fecha y monto exacto del pedido en USD.
 * En la misma transacción confirma el pedido y emite la comanda única (inicia preparación y cronómetro).
 * Si ya no hay existencias (pago tardío tras vencer la reserva) el pago queda registrado y el pedido confirmado
 * sin comanda, con alerta para resolver (sustituir o reembolsar).
 */
export async function verificarTransferencia(tx: PoolClient, actor: Actor, pedidoId: string, d: { banco: string; referencia: string; fecha_abono: string; monto_centavos: number; moneda?: string; clave_idempotencia?: string }) {
  exigir(actor, "caja.verificar_transferencias");
  if (d.clave_idempotencia) {
    const ya = await q1<{ id: string }>("select id from pagos where clave_idempotencia=$1", [d.clave_idempotencia], tx);
    if (ya) return { pago_id: ya.id, duplicado: true, comanda: null, advertencias: ["Confirmación repetida: no se duplicó."] };
  }
  const cfg = await leerConfig(tx);
  const turno = await exigirTurno(tx);
  const p = await bloquearPedido(tx, pedidoId);
  if (p.canal !== "whatsapp") throw falla("VALIDACION", "La verificación de transferencia previa aplica a pedidos directos por WhatsApp.");
  if (p.estado === "cancelado") throw falla("ESTADO", "El pedido está cancelado: registra el abono como pago tardío y gestiona el reembolso.");
  if (p.estado_pago === "pagado") throw falla("CONFLICTO", "Este pedido ya tiene el pago confirmado.");
  if ((d.moneda ?? "USD") !== "USD") throw falla("VALIDACION", "Solo se aceptan abonos en dólares (USD).");
  validarDatosBancarios(d, cfg);
  if (Math.round(d.monto_centavos) !== Number(p.total_centavos)) throw falla("VALIDACION", `El monto verificado ($${(d.monto_centavos / 100).toFixed(2)}) no coincide con el total del pedido ($${(Number(p.total_centavos) / 100).toFixed(2)}).`);
  const ref = d.referencia.trim().toUpperCase();
  const usada = await q1<{ pedido_id: string }>("select pedido_id from pagos where metodo='transferencia' and estado='confirmado' and banco=$1 and upper(referencia_bancaria)=$2", [d.banco, ref], tx);
  if (usada) throw falla("CONFLICTO", "Esa referencia bancaria ya confirmó otro pago. Posible comprobante reutilizado.");
  const pago = await q1<{ id: string }>(
    `insert into pagos(pedido_id, metodo, monto_centavos, estado, banco, referencia_bancaria, fecha_abono, comprobante_cliente_recibido, verificado_por, verificado_en, turno_id, clave_idempotencia)
     values ($1,'transferencia',$2,'confirmado',$3,$4,$5,$6,$7,now(),$8,$9) returning id`,
    [pedidoId, Number(p.total_centavos), d.banco, ref, d.fecha_abono, p.estado_pago === "por_verificar", actor.usuarioId, turno.id, d.clave_idempotencia ?? null], tx);
  await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, pedido_id, pago_id, usuario_id) values ($1,'venta','transferencia',$2,$3,$4,$5,$6)",
    [turno.id, Number(p.total_centavos), `Transferencia pedido #${p.numero}`, pedidoId, pago!.id, actor.usuarioId], tx);
  // conciliación automática con el extracto importado, si existe el movimiento
  await q(`update movimientos_bancarios set conciliado_con = $1, conciliado_en = now()
           where conciliado_con is null and banco = $2 and upper(referencia) = $3 and monto_centavos = $4`, [`pago:${pago!.id}`, d.banco, ref, Number(p.total_centavos)], tx);
  await q("update pedidos set estado_pago='pagado', estado = case when estado='pendiente_pago' then 'confirmado' else estado end, version=version+1 where id=$1", [pedidoId], tx);
  await evento(tx, pedidoId, "transferencia_verificada", actor, p.estado, "confirmado", `${d.banco} · ref. ${ref} · ${d.fecha_abono}`);
  await auditar(tx, actor, "caja.verificar_transferencia", "pedido", pedidoId, { banco: d.banco, referencia: ref, monto: d.monto_centavos });
  const advertencias: string[] = [];
  let comanda = null;
  await tx.query("savepoint comanda");
  try { comanda = await emitirComanda(tx, actor, pedidoId); await tx.query("release savepoint comanda"); }
  catch (e) {
    await tx.query("rollback to savepoint comanda");
    if (!(e instanceof ErrorDominio)) throw e;
    advertencias.push(`Pago confirmado, pero la comanda no se emitió: ${e.message}`);
    await evento(tx, pedidoId, "alerta_stock", actor, null, null, `Pago tardío sin disponibilidad: ${e.message}`);
  }
  return { pago_id: pago!.id, duplicado: false, comanda, advertencias };
}

export async function rechazarTransferencia(tx: Tx, actor: Actor, pedidoId: string, motivo: string) {
  exigir(actor, "caja.verificar_transferencias");
  if (!motivo || motivo.trim().length < 4) throw falla("VALIDACION", "Indica por qué no se pudo verificar.");
  const p = await bloquearPedido(tx, pedidoId);
  if (p.estado_pago !== "por_verificar" && p.estado_pago !== "pendiente") throw falla("ESTADO", "No hay transferencia por verificar.");
  await q("update pedidos set estado_pago='pendiente', version=version+1 where id=$1", [pedidoId], tx);
  await evento(tx, pedidoId, "transferencia_no_verificada", actor, null, null, motivo.trim());
  await auditar(tx, actor, "caja.rechazar_transferencia", "pedido", pedidoId, { motivo });
}

export async function reembolsar(tx: Tx, actor: Actor, pagoId: string, motivo: string) {
  exigir(actor, "caja.reembolsar");
  if (!motivo || motivo.trim().length < 4) throw falla("VALIDACION", "Indica el motivo del reembolso.");
  const turno = await exigirTurno(tx);
  const pg = await q1<{ id: string; pedido_id: string; metodo: string; monto_centavos: string; estado: string }>("select * from pagos where id=$1 for update", [pagoId], tx);
  if (!pg || pg.estado !== "confirmado") throw falla("ESTADO", "Solo se reembolsa un pago confirmado.");
  // AHP-004: si el pago ya tuvo reembolsos parciales (devoluciones), solo se devuelve el resto: nunca más de lo cobrado.
  // La fila en «reembolsos» se inserta ANTES de revertir el pago (el disparador exige pago confirmado y aplica el tope).
  const previo = await q1<{ s: string }>("select coalesce(sum(monto_centavos),0) s from reembolsos where pago_id=$1", [pagoId], tx);
  const resto = Number(pg.monto_centavos) - Number(previo?.s ?? 0);
  if (resto > 0) await q(`insert into reembolsos(pago_id, pedido_id, metodo, monto_centavos, referencia, motivo, turno_id, usuario_id) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [pagoId, pg.pedido_id, pg.metodo, resto, pg.metodo === "efectivo" ? null : `REVERSO-${pagoId.slice(0, 8)}`, `Reverso del pago: ${motivo.trim()}`.slice(0, 200), turno.id, actor.usuarioId], tx);
  await q("update pagos set estado='revertido', motivo_rechazo=$2 where id=$1", [pagoId, motivo.trim()], tx);
  if (resto > 0) await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, pedido_id, pago_id, usuario_id) values ($1,'reembolso',$2,$3,$4,$5,$6,$7)",
    [turno.id, pg.metodo, resto, `Reembolso: ${motivo.trim()}`.slice(0, 200), pg.pedido_id, pagoId, actor.usuarioId], tx);
  const s = await q1<{ n: string }>("select count(*) n from pagos where pedido_id=$1 and estado='confirmado'", [pg.pedido_id], tx);
  await q(`update pedidos set estado_pago = case when $2::int = 0 then 'reembolsado' else 'pendiente' end, version=version+1 where id=$1`, [pg.pedido_id, Number(s?.n ?? 0)], tx);
  await evento(tx, pg.pedido_id, "reembolso", actor, null, null, `${pg.metodo} $${(resto / 100).toFixed(2)}: ${motivo.trim()}`);
  await auditar(tx, actor, "caja.reembolso", "pago", pagoId, { motivo, monto: resto, reembolsado_antes: Number(previo?.s ?? 0) });
}

export async function movimientoManual(tx: Tx, actor: Actor, d: { tipo: "retiro" | "ingreso"; monto_centavos: number; concepto: string }) {
  exigir(actor, "caja.turno");
  const turno = await exigirTurno(tx);
  if (!(Number.isInteger(d.monto_centavos) && d.monto_centavos > 0)) throw falla("VALIDACION", "Monto no válido.");
  if (!d.concepto || d.concepto.trim().length < 3) throw falla("VALIDACION", "Indica el concepto.");
  await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, usuario_id) values ($1,$2,'efectivo',$3,$4,$5)", [turno.id, d.tipo, d.monto_centavos, d.concepto.trim().slice(0, 200), actor.usuarioId], tx);
  await auditar(tx, actor, `caja.${d.tipo}`, "turno", turno.id, d);
}

/** Resumen del turno: lo que debería haber en efectivo y lo que falta resolver antes del cierre. */
export async function resumenTurno(tx: Tx, turnoId: string) {
  const t = await q1<{ id: string; numero: number; fondo_inicial_centavos: string; abierto_en: Date; cerrado_en: Date | null }>("select * from turnos_caja where id=$1", [turnoId], tx);
  if (!t) throw falla("NO_ENCONTRADO", "Turno no encontrado.");
  const movs = await q<{ tipo: string; metodo: string; total: string; n: string }>("select tipo, metodo, sum(monto_centavos) total, count(*) n from movimientos_caja where turno_id=$1 group by tipo, metodo", [turnoId], tx);
  const suma = (tipo: string, metodo?: string) => movs.filter((m) => m.tipo === tipo && (!metodo || m.metodo === metodo)).reduce((s, m) => s + Number(m.total), 0);
  const efectivoEsperado = Number(t.fondo_inicial_centavos) + suma("venta", "efectivo") + suma("ingreso", "efectivo") - suma("retiro", "efectivo") - suma("gasto", "efectivo") - suma("reembolso", "efectivo");
  const desde = t.abierto_en, hasta = t.cerrado_en ?? new Date();
  const pendientes = await q1<{ por_cobrar: string; por_verificar: string; sin_factura: string; impresion: string }>(
    `select count(*) filter (where estado_pago='pendiente' and canal in ('mostrador','whatsapp') and estado <> 'cancelado') por_cobrar,
            count(*) filter (where estado_pago='por_verificar') por_verificar,
            count(*) filter (where estado_fiscal in ('pendiente','rechazado','incidencia') and estado_pago in ('pagado','pagado_plataforma')) sin_factura,
            (select count(*) from trabajos_impresion where estado in ('error','incierto') and creado_en between $1 and $2) impresion
     from pedidos where creado_en between $1 and $2`, [desde, hasta], tx);
  const porCanal = await q<{ canal: string; n: string; total: string }>(
    "select canal, count(*) n, sum(total_centavos) total from pedidos where creado_en between $1 and $2 and estado <> 'cancelado' group by canal", [desde, hasta], tx);
  // AHP-004 §5: conciliación por forma de pago y atribución por usuario. Solo pagos CONFIRMADOS cuentan como ingreso;
  // las transferencias por verificar quedan fuera hasta que caja las vea en el banco.
  const metodos = ["efectivo", "tarjeta", "transferencia"] as const;
  const conciliacion = metodos.map((m) => ({ metodo: m, cobrado_centavos: suma("venta", m), reembolsado_centavos: suma("reembolso", m), neto_centavos: suma("venta", m) - suma("reembolso", m),
    operaciones: movs.filter((x) => x.metodo === m && x.tipo === "venta").reduce((s2, x) => s2 + Number(x.n), 0) }));
  const porUsuario = await q<{ usuario: string; tipo: string; metodo: string; total: string; n: string }>(
    `select u.nombre usuario, m.tipo, m.metodo, sum(m.monto_centavos) total, count(*) n from movimientos_caja m join usuarios u on u.id = m.usuario_id
     where m.turno_id=$1 group by u.nombre, m.tipo, m.metodo order by u.nombre`, [turnoId], tx);
  const extra = await q1<{ por_verificar_monto: string; anulados: string; devoluciones: string; devoluciones_valor: string; mixtos: string }>(
    `select (select coalesce(sum(total_centavos),0) from pedidos where estado_pago='por_verificar' and creado_en between $2 and $3) por_verificar_monto,
            (select count(*) from pagos where turno_id=$1 and estado='revertido') anulados,
            (select count(*) from devoluciones where turno_id=$1) devoluciones,
            (select coalesce(sum(valor_centavos),0) from devoluciones where turno_id=$1) devoluciones_valor,
            (select count(*) from (select pedido_id from pagos where turno_id=$1 and estado='confirmado' group by pedido_id having count(distinct metodo) > 1) x) mixtos`, [turnoId, desde, hasta], tx);
  return {
    conciliacion, por_usuario: porUsuario.map((u) => ({ usuario: u.usuario, tipo: u.tipo, metodo: u.metodo, total_centavos: Number(u.total), operaciones: Number(u.n) })),
    transferencias_por_verificar_centavos: Number(extra?.por_verificar_monto ?? 0), pagos_anulados: Number(extra?.anulados ?? 0), pedidos_pago_mixto: Number(extra?.mixtos ?? 0),
    devoluciones: { cantidad: Number(extra?.devoluciones ?? 0), valor_centavos: Number(extra?.devoluciones_valor ?? 0) },
    turno: t, efectivo_esperado_centavos: efectivoEsperado,
    ventas: { efectivo: suma("venta", "efectivo"), tarjeta: suma("venta", "tarjeta"), transferencia: suma("venta", "transferencia") },
    ingresos: suma("ingreso"), retiros: suma("retiro"), gastos_efectivo: suma("gasto", "efectivo"), reembolsos: suma("reembolso"),
    pendientes: Object.fromEntries(Object.entries(pendientes ?? {}).map(([k, v]) => [k, Number(v)])),
    por_canal: porCanal.map((c) => ({ canal: c.canal, pedidos: Number(c.n), total_centavos: Number(c.total) })),
    nota_plataformas: "Las ventas de PedidosYa y Uber Eats no son efectivo de caja: se concilian en Finanzas › Liquidaciones.",
  };
}

/** Cierre con arqueo: efectivo contado contra esperado; la diferencia queda registrada, nunca ajustada en silencio. */
/** Denominaciones del dólar en centavos (billetes y monedas) para el conteo del arqueo. */
export const DENOMINACIONES = [10000, 5000, 2000, 1000, 500, 100, 50, 25, 10, 5, 1];

export async function cerrarTurno(tx: Tx, actor: Actor, d: { efectivo_contado_centavos: number; observaciones?: string; denominaciones?: Record<string, number> | null; tarjeta_lote_centavos?: number | null }) {
  exigir(actor, "caja.turno");
  const t = await q1<{ id: string; numero: number }>("select id, numero from turnos_caja where estado='abierto' for update", [], tx);
  if (!t) throw falla("ESTADO", "No hay turno abierto.");
  // conteo por denominación (opcional): si se da, el efectivo contado es exactamente su suma
  let conteo: Record<string, number> | null = null;
  if (d.denominaciones && Object.keys(d.denominaciones).length) {
    conteo = {};
    for (const [k, v] of Object.entries(d.denominaciones)) {
      if (!DENOMINACIONES.includes(Number(k))) throw falla("VALIDACION", "Denominación no válida en el conteo.");
      if (!(Number.isInteger(v) && v >= 0 && v <= 100000)) throw falla("VALIDACION", "Cantidad no válida en el conteo.");
      if (v) conteo[k] = v;
    }
    const suma = Object.entries(conteo).reduce((s, [k, v]) => s + Number(k) * v, 0);
    if (d.efectivo_contado_centavos != null && Number.isInteger(d.efectivo_contado_centavos) && d.efectivo_contado_centavos !== suma) throw falla("VALIDACION", "El efectivo contado no coincide con el conteo por denominaciones.");
    d.efectivo_contado_centavos = suma;
  }
  if (!(Number.isInteger(d.efectivo_contado_centavos) && d.efectivo_contado_centavos >= 0)) throw falla("VALIDACION", "Efectivo contado no válido.");
  const r = await resumenTurno(tx, t.id);
  const dif = d.efectivo_contado_centavos - r.efectivo_esperado_centavos;
  // cierre de lote del datáfono (opcional): se compara con lo registrado en tarjeta
  const tarjeta = r.conciliacion.find((c) => c.metodo === "tarjeta")!.neto_centavos;
  const lote = d.tarjeta_lote_centavos == null ? null : Math.round(Number(d.tarjeta_lote_centavos));
  if (lote != null && !(Number.isInteger(lote) && lote >= 0)) throw falla("VALIDACION", "Total del lote de tarjeta no válido.");
  const difTarjeta = lote == null ? null : lote - tarjeta;
  if ((dif !== 0 || (difTarjeta ?? 0) !== 0) && (!d.observaciones || d.observaciones.trim().length < 5)) throw falla("VALIDACION", "Hay diferencia en el arqueo: explica la diferencia en observaciones.");
  const arqueo = { denominaciones: conteo, efectivo_contado_centavos: d.efectivo_contado_centavos, efectivo_esperado_centavos: r.efectivo_esperado_centavos, diferencia_efectivo_centavos: dif,
    tarjeta_registrada_centavos: tarjeta, tarjeta_lote_centavos: lote, diferencia_tarjeta_centavos: difTarjeta,
    transferencias_verificadas_centavos: r.conciliacion.find((c) => c.metodo === "transferencia")!.neto_centavos, transferencias_por_verificar_centavos: r.transferencias_por_verificar_centavos };
  await q(`update turnos_caja set estado='cerrado', cerrado_por=$2, cerrado_en=now(), efectivo_contado_centavos=$3, efectivo_esperado_centavos=$4, diferencia_centavos=$5, resumen=$6, observaciones=$7, arqueo=$8 where id=$1`,
    [t.id, actor.usuarioId, d.efectivo_contado_centavos, r.efectivo_esperado_centavos, dif, JSON.stringify(r), (d.observaciones ?? "").trim().slice(0, 500), JSON.stringify(arqueo)], tx);
  const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
  const texto = [`CIERRE DE CAJA · TURNO ${t.numero}`, "SIN VALIDEZ TRIBUTARIA", "-".repeat(42),
    `Fondo inicial:       ${usd(Number(r.turno.fondo_inicial_centavos))}`, `Ventas efectivo:     ${usd(r.ventas.efectivo)}`, `Ventas tarjeta:      ${usd(r.ventas.tarjeta)}`,
    `Ventas transferencia:${usd(r.ventas.transferencia)}`, `Retiros:             ${usd(r.retiros)}`, `Reembolsos:          ${usd(r.reembolsos)}`,
    `Efectivo esperado:   ${usd(r.efectivo_esperado_centavos)}`, `Efectivo contado:    ${usd(d.efectivo_contado_centavos)}`, `Diferencia:          ${usd(dif)}`,
    ...(conteo ? ["Conteo:", ...Object.entries(conteo).sort((a, b) => Number(b[0]) - Number(a[0])).map(([k, v]) => `  ${v} × ${usd(Number(k))}`)] : []),
    ...(lote != null ? [`Lote tarjeta:        ${usd(lote)} (dif. ${usd(difTarjeta!)})`] : []),
    `Transf. por verificar (no es ingreso): ${usd(r.transferencias_por_verificar_centavos)}`,
    `Pendientes de cobro: ${r.pendientes.por_cobrar} · por verificar: ${r.pendientes.por_verificar} · sin comprobante: ${r.pendientes.sin_factura}`].join("\n");
  await encolarCaja(tx, "cierre_caja", `cierre:${t.id}`, texto, null);
  await auditar(tx, actor, "caja.cerrar_turno", "turno", t.id, { contado: d.efectivo_contado_centavos, esperado: r.efectivo_esperado_centavos, diferencia: dif, diferencia_tarjeta: difTarjeta });
  return { ...r, diferencia_centavos: dif, arqueo };
}
