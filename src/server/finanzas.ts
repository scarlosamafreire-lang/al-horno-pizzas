// Finanzas operativas (sin contabilidad formal): ingresos y gastos, costo real de producción desde el kardex,
// rentabilidad por pizza y por canal, comisiones de plataformas, liquidaciones y conciliación bancaria.
// Regla: un costo desconocido se muestra como PENDIENTE, nunca como cero; una comisión sin contrato tampoco se inventa.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import type { Actor } from "./seguridad/permisos";

export type Rango = { desde: string; hasta: string }; // fechas ISO (día de Ecuador), inclusivas

export function validarRango(r: Partial<Rango>): Rango {
  const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(r.desde ?? "") ? r.desde! : hoy;
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(r.hasta ?? "") ? r.hasta! : hoy;
  if (hasta < desde) throw falla("VALIDACION", "El rango de fechas está invertido.");
  return { desde, hasta };
}

export async function registrarGasto(tx: Tx, actor: Actor, d: { fecha: string; categoria: string; descripcion: string; monto_centavos: number; metodo: string; proveedor_id?: string | null; documento?: string | null; desde_caja?: boolean }) {
  exigir(actor, "finanzas.gestionar");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) throw falla("VALIDACION", "Fecha no válida.");
  if (!(Number.isInteger(d.monto_centavos) && d.monto_centavos > 0)) throw falla("VALIDACION", "Monto no válido.");
  if (!d.descripcion || d.descripcion.trim().length < 3) throw falla("VALIDACION", "Describe el gasto.");
  let turno: string | null = null;
  if (d.desde_caja) {
    if (d.metodo !== "efectivo") throw falla("VALIDACION", "Solo un gasto en efectivo sale de la caja.");
    const t = await q1<{ id: string }>("select id from turnos_caja where estado='abierto'", [], tx);
    if (!t) throw falla("ESTADO", "No hay turno abierto para pagar desde caja.");
    turno = t.id;
  }
  const g = await q1<{ id: string }>("insert into gastos(fecha, categoria, descripcion, monto_centavos, metodo, proveedor_id, documento, turno_id, creado_por) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
    [d.fecha, d.categoria, d.descripcion.trim().slice(0, 200), d.monto_centavos, d.metodo, d.proveedor_id ?? null, d.documento?.trim().slice(0, 60) || null, turno, actor.usuarioId], tx);
  if (turno) await q("insert into movimientos_caja(turno_id, tipo, metodo, monto_centavos, concepto, usuario_id) values ($1,'gasto','efectivo',$2,$3,$4)", [turno, d.monto_centavos, `Gasto: ${d.descripcion.trim()}`.slice(0, 200), actor.usuarioId], tx);
  await auditar(tx, actor, "finanzas.gasto", "gasto", g!.id, { monto: d.monto_centavos, categoria: d.categoria });
  return g!.id;
}

// ── Definiciones (AHP-003 §3; política provisional hasta aprobación de la propietaria y su asesoría) ──────────
// • Pedido recibido: creado en el período y no cancelado. Es actividad, NO venta.
// • Venta realizada: pedido FINALIZADO (entregado, servido, retirado o entregado a domicilio), por fecha de cierre.
//   Una reserva de WhatsApp sin transferencia verificada, un pedido en cocina o uno sin cobrar no son ventas.
// • Ingreso del local (con IVA): precio de lista − descuento del local (+ envío propio). El descuento que financia la
//   plataforma (aporte) NO reduce el ingreso del local: lo paga la plataforma en la liquidación. El envío de un
//   pedido de plataforma se considera de la plataforma (pendiente de confirmar con cada contrato).
// • Base neta e IVA: el mismo cálculo por línea y tarifa que la factura electrónica (sin tasa global fija).
// • Costo estimado: fórmula de la receta congelada al vender. Costo real: lo consumido en el kardex (lotes FEFO).
// • Comisión real: la del reporte de liquidación, repartida entre sus pedidos. Comisión estimada: % del contrato
//   cargado × precio de lista. Sin contrato ni liquidación: FALTA, y el resultado no se calcula.
// • Devoluciones: valor comercial de lo devuelto (tabla devoluciones) más el reverso total de un pago de una venta
//   ENTREGADA; restan a la venta. Saldo a favor por modificación y reembolsos de pedidos cancelados no (nunca fueron venta). Cancelaciones: no son venta;
//   su costo consumido figura como merma.
import { computeDocument } from "@/lib/sri/calc.js";
import { leerConfigFiscal } from "./fiscal/configuracion";

const EXTERNOS = new Set(["pedidosya", "ubereats"]);
export const enRango = (col: string, a = "$1", b = "$2") => `${col} >= (${a}::date)::timestamp at time zone 'America/Guayaquil' and ${col} < (${b}::date + 1)::timestamp at time zone 'America/Guayaquil'`;

type FilaVenta = { id: string; numero: number; canal: string; modalidad: string; estado_pago: string; finalizado_en: Date; subtotal: number; descuento: number; envio: number;
  total: number; financiado: string | null; costo_real: number | null; consumos: number; comision_real: number | null; liquidado: boolean;
  items: { id: string; producto: string; tamano: string | null; cantidad: number; total: number; iva: string; costo: number | null }[] };

export type DesgloseVenta = { ingreso: number; base: number; iva: number; descuento_local: number; aporte_plataforma: number; envio: number; precio_lista: number;
  lineas: { item_id: string | null; base: number }[] };

/** Desglose fiscal del ingreso del local para un pedido, con el mismo motor que la factura. */
export function desgloseVenta(f: Pick<FilaVenta, "canal" | "subtotal" | "descuento" | "envio" | "financiado" | "items">, cfg: { iva_envio: string; precios_incluyen_iva: boolean }): DesgloseVenta {
  const externo = EXTERNOS.has(f.canal);
  const aporte = f.financiado === "plataforma" ? f.descuento : 0;
  const local = f.descuento - aporte;
  const envio = externo ? 0 : f.envio;
  const pesos = f.items.map((i) => i.total);
  const reparto = repartir(local, pesos);
  const lineas = f.items.map((i, k) => ({ code: i.id, description: "x", quantity: i.cantidad, gross: i.total / 100, discount: reparto[k] / 100, ivaCode: i.iva, unit: 0 }));
  if (envio > 0) lineas.push({ code: "ENVIO", description: "envio", quantity: 1, gross: envio / 100, discount: 0, ivaCode: cfg.iva_envio, unit: 0 });
  if (!lineas.length) return { ingreso: 0, base: 0, iva: 0, descuento_local: local, aporte_plataforma: aporte, envio, precio_lista: f.subtotal, lineas: [] };
  const d = computeDocument(lineas, { priceIncludesIva: cfg.precios_incluyen_iva });
  return { ingreso: d.cents.paid, base: d.cents.totalSinImpuestos, iva: d.cents.totalIva, descuento_local: local, aporte_plataforma: aporte, envio, precio_lista: f.subtotal,
    lineas: d.detalles.map((x: { codigoPrincipal: string; _cents: { base: number } }) => ({ item_id: x.codigoPrincipal === "ENVIO" ? null : x.codigoPrincipal, base: x._cents.base })) };
}

/** Reparto proporcional en centavos enteros (el resto va a las líneas mayores). */
export function repartir(total: number, pesos: number[]) {
  const suma = pesos.reduce((a, b) => a + b, 0);
  if (!suma || !total) return pesos.map(() => 0);
  const base = pesos.map((p) => Math.floor((total * p) / suma));
  let resto = total - base.reduce((a, b) => a + b, 0);
  const orden = pesos.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; resto > 0; k = (k + 1) % orden.length, resto--) base[orden[k][1]]++;
  return base;
}

async function configDesglose() {
  const c = await leerConfigFiscal();
  return { iva_envio: c?.iva_envio ?? "4", precios_incluyen_iva: c?.precios_incluyen_iva ?? true };
}

/** Pedidos finalizados (ventas realizadas) del período, con líneas, costos y comisión real si ya se liquidaron. */
async function ventasRealizadas(r: Rango, canal?: string): Promise<FilaVenta[]> {
  const filas = await q<{ id: string; numero: number; canal: string; modalidad: string; estado_pago: string; finalizado_en: Date; subtotal_centavos: string; descuento_centavos: string;
    envio_centavos: string; total_centavos: string; descuento_financiado_por: string | null; costo_real: string | null; consumos: string; comision_real: string | null; liquidado: boolean; items: FilaVenta["items"] }>(
    `select p.id, p.numero, p.canal, p.modalidad, p.estado_pago, p.finalizado_en, p.subtotal_centavos, p.descuento_centavos, p.envio_centavos, p.total_centavos, p.descuento_financiado_por,
       (select sum(-k.cantidad * k.costo_unitario) from kardex k where k.pedido_id = p.id and k.tipo in ('consumo','recuperacion')) costo_real,
       (select count(*) from kardex k where k.pedido_id = p.id and k.tipo = 'consumo') consumos,
       lp.comision_centavos comision_real, lp.pedido_id is not null liquidado,
       coalesce((select json_agg(json_build_object('id', i.id, 'producto', pr.nombre, 'tamano', t.nombre, 'cantidad', i.cantidad, 'total', i.total_centavos, 'iva', i.iva_codigo, 'costo', i.costo_centavos) order by i.id)
                 from pedido_items i join productos pr on pr.id = i.producto_id left join tamanos t on t.id = i.tamano_id where i.pedido_id = p.id), '[]') items
     from pedidos p left join liquidacion_pedidos lp on lp.pedido_id = p.id
     where p.estado = 'finalizado' and ${enRango("p.finalizado_en")} ${canal ? "and p.canal = $3" : ""} order by p.finalizado_en`, canal ? [r.desde, r.hasta, canal] : [r.desde, r.hasta]);
  return filas.map((f) => ({ id: f.id, numero: f.numero, canal: f.canal, modalidad: f.modalidad, estado_pago: f.estado_pago, finalizado_en: f.finalizado_en,
    subtotal: Number(f.subtotal_centavos), descuento: Number(f.descuento_centavos), envio: Number(f.envio_centavos), total: Number(f.total_centavos), financiado: f.descuento_financiado_por,
    costo_real: f.costo_real == null ? null : Number(f.costo_real), consumos: Number(f.consumos), comision_real: f.liquidado ? Number(f.comision_real) : null, liquidado: f.liquidado,
    items: f.items.map((i) => ({ ...i, total: Number(i.total), costo: i.costo == null ? null : Number(i.costo) })) }));
}

const contratos = async () => new Map((await q<{ canal: string; comision_pct: string | null }>("select canal, comision_pct from integraciones")).map((c) => [c.canal, c.comision_pct == null ? null : Number(c.comision_pct)]));

/** Comisión de un pedido: real (liquidación) > estimada (contrato) > falta. Los canales propios no pagan comisión. */
function comisionDe(f: FilaVenta, pct: Map<string, number | null>): { centavos: number | null; fuente: "no_aplica" | "real" | "estimada" | "falta" } {
  if (!EXTERNOS.has(f.canal)) return { centavos: 0, fuente: "no_aplica" };
  if (f.liquidado) return { centavos: f.comision_real ?? 0, fuente: "real" };
  const c = pct.get(f.canal);
  return c == null ? { centavos: null, fuente: "falta" } : { centavos: Math.round((f.subtotal * c) / 100), fuente: "estimada" };
}
const costoEstimadoDe = (f: FilaVenta) => f.items.some((i) => i.costo == null) ? null : f.items.reduce((s, i) => s + (i.costo ?? 0), 0);

/** Estado de resultados operativo del período (informativo; no es contabilidad formal). */
export async function resumenFinanciero(r: Rango) {
  const [ventas, cfg, pct] = await Promise.all([ventasRealizadas(r), configDesglose(), contratos()]);
  const [recibidos, enProceso, reservas, cancel, cobros, devol, mermas, gastos] = await Promise.all([
    q1<{ n: string; t: string }>(`select count(*) n, coalesce(sum(total_centavos),0) t from pedidos p where estado <> 'cancelado' and ${enRango("p.creado_en")}`, [r.desde, r.hasta]),
    q1<{ n: string; t: string }>(`select count(*) n, coalesce(sum(total_centavos),0) t from pedidos p where estado not in ('cancelado','finalizado') and ${enRango("p.creado_en")}`, [r.desde, r.hasta]),
    q1<{ n: string; t: string }>(`select count(*) n, coalesce(sum(total_centavos),0) t from pedidos p where canal='whatsapp' and estado_pago in ('pendiente','por_verificar') and estado <> 'cancelado' and ${enRango("p.creado_en")}`, [r.desde, r.hasta]),
    q1<{ n: string; t: string }>(`select count(*) n, coalesce(sum(total_centavos),0) t from pedidos p where estado = 'cancelado' and ${enRango("p.cancelado_en")}`, [r.desde, r.hasta]),
    q<{ metodo: string; t: string }>(`select metodo, sum(monto_centavos) t from pagos pg where estado in ('confirmado','revertido') and ${enRango("coalesce(pg.verificado_en, pg.creado_en)")} group by metodo`, [r.desde, r.hasta]),
    // AHP-004: la devolución COMERCIAL (valor de lo devuelto) es la que resta a la venta, no el dinero que sale de caja:
    // un reembolso del saldo a favor de una modificación ya está reflejado en el total editado del pedido, y el de un
    // pedido cancelado nunca fue venta. Los reembolsos de caja se informan aparte.
    q1<{ n: string; t: string; r: string }>(`select count(*) n, coalesce(sum(monto),0) t, coalesce(sum(reemb),0) r from (select d.pedido_id, d.valor_centavos monto, d.reembolso_centavos reemb, d.creado_en en from devoluciones d
       union all
       select r.pedido_id, r.monto_centavos, r.monto_centavos, r.en from reembolsos r join pedidos p on p.id = r.pedido_id
       where r.devolucion_id is null and p.estado = 'finalizado' and r.motivo like 'Reverso del pago:%') d where ${enRango("d.en")}`, [r.desde, r.hasta]),
    q1<{ costo: string; pendientes: string }>(`select coalesce(sum(costo_centavos),0) costo, count(*) filter (where costo_centavos is null) pendientes from mermas p where origen not in ('modificacion','devolucion') and ${enRango("p.en")}`, [r.desde, r.hasta]),
    q<{ categoria: string; total: string }>("select categoria, sum(monto_centavos) total from gastos where fecha between $1 and $2 group by categoria order by 2 desc", [r.desde, r.hasta]),
  ]);
  let ingreso = 0, base = 0, iva = 0, descLocal = 0, aporte = 0, envio = 0, costoReal = 0, costoEst = 0, sinCosto = 0, comReal = 0, comEst = 0, sinComision = 0, porCobrar = 0;
  let porLiquidar = 0, porLiquidarN = 0;
  const proporcionBase = new Map<string, number>();
  for (const f of ventas) {
    const d = desgloseVenta(f, cfg);
    ingreso += d.ingreso; base += d.base; iva += d.iva; descLocal += d.descuento_local; aporte += d.aporte_plataforma; envio += d.envio;
    proporcionBase.set(f.id, d.ingreso ? d.base / d.ingreso : 0);
    const est = costoEstimadoDe(f);
    if (est == null || (f.items.length && !f.consumos)) sinCosto++;
    costoEst += est ?? 0; costoReal += f.costo_real ?? 0;
    const c = comisionDe(f, pct);
    if (c.fuente === "real") comReal += c.centavos!; else if (c.fuente === "estimada") comEst += c.centavos!; else if (c.fuente === "falta") sinComision++;
    if (f.estado_pago === "pendiente") porCobrar += f.total;
    if (EXTERNOS.has(f.canal) && !f.liquidado) { porLiquidar += d.ingreso; porLiquidarN++; }
  }
  // devoluciones: base neta proporcional al desglose fiscal de cada pedido reembolsado
  const [reemb, cajaReemb] = await Promise.all([
    q<{ pedido_id: string; monto: string; base: string | null; total: string }>(
      `select d.pedido_id, d.monto, null::text base, p.total_centavos total from (select d.pedido_id, d.valor_centavos monto, d.reembolso_centavos reemb, d.creado_en en from devoluciones d
       union all
       select r.pedido_id, r.monto_centavos, r.monto_centavos, r.en from reembolsos r join pedidos p on p.id = r.pedido_id
       where r.devolucion_id is null and p.estado = 'finalizado' and r.motivo like 'Reverso del pago:%') d join pedidos p on p.id = d.pedido_id where ${enRango("d.en")}`, [r.desde, r.hasta]),
    q1<{ n: string; t: string }>(`select count(*) n, coalesce(sum(monto_centavos),0) t from movimientos_caja m where tipo='reembolso' and ${enRango("m.en")}`, [r.desde, r.hasta]),
  ]);
  // proporción base/ingreso del pedido devuelto (si se vendió en otro período, se recalcula con su desglose)
  const faltaProp = reemb.filter((x) => !proporcionBase.has(x.pedido_id)).map((x) => x.pedido_id);
  if (faltaProp.length) {
    const otras = await q<{ id: string; canal: string; subtotal_centavos: string; descuento_centavos: string; envio_centavos: string; descuento_financiado_por: string | null; items: FilaVenta["items"] }>(
      `select p.id, p.canal, p.subtotal_centavos, p.descuento_centavos, p.envio_centavos, p.descuento_financiado_por,
         coalesce((select json_agg(json_build_object('id', i.id, 'producto', '', 'tamano', null, 'cantidad', i.cantidad, 'total', i.total_centavos, 'iva', i.iva_codigo, 'costo', null) order by i.id) from pedido_items i where i.pedido_id = p.id), '[]') items
       from pedidos p where p.id = any($1::uuid[])`, [faltaProp]);
    for (const o of otras) {
      const d = desgloseVenta({ canal: o.canal, subtotal: Number(o.subtotal_centavos), descuento: Number(o.descuento_centavos), envio: Number(o.envio_centavos), financiado: o.descuento_financiado_por,
        items: o.items.map((i) => ({ ...i, total: Number(i.total) })) }, cfg);
      proporcionBase.set(o.id, d.ingreso ? d.base / d.ingreso : 0);
    }
  }
  const devolucionesBase = reemb.reduce((s, x) => s + Math.round(Number(x.monto) * (proporcionBase.get(x.pedido_id) ?? 1 / 1.15)), 0);
  const devoluciones = Number(devol!.t);
  const totalGastos = gastos.reduce((s, g) => s + Number(g.total), 0);
  const merma = Math.round(Number(mermas!.costo));
  const faltantes: string[] = [];
  if (sinCosto) faltantes.push(`${sinCosto} venta(s) sin costo de receta o sin consumo registrado`);
  if (sinComision) faltantes.push(`${sinComision} venta(s) de plataforma sin contrato de comisión ni liquidación`);
  if (Number(mermas!.pendientes)) faltantes.push(`${mermas!.pendientes} merma(s) sin costo`);
  const estado = faltantes.length ? "incompleto" : comEst > 0 ? "estimado" : "completo";
  const comisiones = comReal + comEst;
  const margen = faltantes.length ? null : Math.round(base - devolucionesBase - costoReal - comisiones);
  return {
    rango: r,
    // compatibilidad: «ventas_centavos» = ventas REALIZADAS con IVA (antes sumaba pedidos no cobrados)
    ventas_centavos: ingreso, venta_neta_centavos: ingreso - devoluciones,
    pedidos: ventas.length, ticket_medio_centavos: ventas.length ? Math.round(ingreso / ventas.length) : 0,
    pedidos_recibidos: { cantidad: Number(recibidos!.n), importe_centavos: Number(recibidos!.t) },
    en_proceso: { cantidad: Number(enProceso!.n), importe_centavos: Number(enProceso!.t) },
    reservas_whatsapp_pendientes: { cantidad: Number(reservas!.n), importe_centavos: Number(reservas!.t) },
    venta_realizada: { pedidos: ventas.length, ingreso_con_iva_centavos: ingreso, base_neta_centavos: base, iva_centavos: iva, descuentos_local_centavos: descLocal, aporte_plataforma_centavos: aporte, envio_centavos: envio },
    por_cobrar_centavos: porCobrar,
    plataformas_por_liquidar: { pedidos: porLiquidarN, ingreso_centavos: porLiquidar },
    cobros: Object.fromEntries(cobros.map((c) => [c.metodo, Number(c.t)])) as Record<string, number>,
    devoluciones_centavos: devoluciones, devoluciones_base_centavos: devolucionesBase, devoluciones_cantidad: Number(devol!.n),
    devoluciones_reembolsadas_centavos: Number(devol!.r),
    reembolsos_caja: { cantidad: Number(cajaReemb!.n), importe_centavos: Number(cajaReemb!.t) },
    cancelaciones: { cantidad: Number(cancel!.n), importe_centavos: Number(cancel!.t) },
    costo: { real_centavos: Math.round(costoReal), estimado_centavos: Math.round(costoEst), pedidos_sin_costo: sinCosto },
    comisiones: { reales_centavos: comReal, estimadas_centavos: comEst, pedidos_sin_comision: sinComision },
    costo_produccion_centavos: Math.round(costoReal), mermas_centavos: merma, comisiones_centavos: comisiones, comision_pendiente: sinComision > 0,
    gastos: gastos.map((g) => ({ categoria: g.categoria, total_centavos: Number(g.total) })), gastos_centavos: totalGastos,
    margen_contribucion_centavos: margen,
    margen_bruto_centavos: margen,
    resultado_operativo_centavos: margen == null ? null : margen - merma - totalGastos,
    resultado: { estado, faltantes },
    nota: "Ventas realizadas = pedidos finalizados. Margen sobre base neta de IVA. Informe operativo, no contabilidad formal.",
  };
}

/** Rentabilidad por producto y tamaño (ventas realizadas, base neta de IVA). Costo real si hay consumo en kardex. */
export async function rentabilidadPorProducto(r: Rango) {
  const [ventas, cfg] = await Promise.all([ventasRealizadas(r), configDesglose()]);
  const acc = new Map<string, { producto: string; tamano: string | null; unidades: number; ventas: number; base: number; costoEst: number; costoReal: number; sinCosto: boolean; real: boolean }>();
  for (const f of ventas) {
    const d = desgloseVenta(f, cfg);
    const est = f.items.map((i) => i.costo);
    const sumaEst = est.reduce<number>((s, c) => s + (c ?? 0), 0);
    for (const [k, i] of f.items.entries()) {
      const clave = `${i.producto}|${i.tamano ?? ""}`;
      const a = acc.get(clave) ?? { producto: i.producto, tamano: i.tamano, unidades: 0, ventas: 0, base: 0, costoEst: 0, costoReal: 0, sinCosto: false, real: true };
      a.unidades += i.cantidad; a.ventas += i.total; a.base += d.lineas.find((l) => l.item_id === i.id)?.base ?? 0;
      if (i.costo == null) a.sinCosto = true; else a.costoEst += i.costo;
      // costo real del pedido repartido por el peso del costo estimado de cada línea
      if (f.costo_real != null && f.consumos && sumaEst > 0 && est[k] != null) a.costoReal += (f.costo_real * (est[k] as number)) / sumaEst; else a.real = false;
      acc.set(clave, a);
    }
  }
  return [...acc.values()].sort((a, b) => b.base - a.base).map((a) => {
    const costo = a.sinCosto ? null : Math.round(a.real ? a.costoReal : a.costoEst);
    return { producto: a.producto, tamano: a.tamano, unidades: a.unidades, ventas_centavos: a.ventas, ventas_netas_centavos: a.base,
      costo_centavos: costo, costo_estimado_centavos: a.sinCosto ? null : Math.round(a.costoEst), costo_fuente: a.sinCosto ? "falta" : a.real ? "real" : "estimado", costo_pendiente: a.sinCosto,
      margen_centavos: costo == null ? null : a.base - costo, margen_pct: costo == null || !a.base ? null : Math.round(((a.base - costo) / a.base) * 1000) / 10 };
  });
}

/** Rentabilidad por canal: base neta, costo real y comisión (real, estimada o faltante, nunca inventada). */
export async function rentabilidadPorCanal(r: Rango) {
  const [ventas, cfg, pct] = await Promise.all([ventasRealizadas(r), configDesglose(), contratos()]);
  return ["mostrador", "whatsapp", "pedidosya", "ubereats"].map((canal) => {
    const vs = ventas.filter((v) => v.canal === canal);
    let ingreso = 0, base = 0, costo = 0, sinCosto = 0, real = 0, est = 0, falta = 0, aporte = 0;
    for (const f of vs) {
      const d = desgloseVenta(f, cfg);
      ingreso += d.ingreso; base += d.base; aporte += d.aporte_plataforma;
      if (f.costo_real == null || costoEstimadoDe(f) == null) sinCosto++; else costo += f.costo_real;
      const c = comisionDe(f, pct);
      if (c.fuente === "real") real += c.centavos!; else if (c.fuente === "estimada") est += c.centavos!; else if (c.fuente === "falta") falta++;
    }
    const externo = EXTERNOS.has(canal);
    const comision = falta ? null : real + est;
    const fuente = !externo ? "no_aplica" : falta ? "falta" : est ? (real ? "mixta" : "estimada") : vs.length ? "real" : "sin_ventas";
    return { canal, pedidos: vs.length, ventas_centavos: ingreso, ventas_netas_centavos: base, aporte_plataforma_centavos: aporte, costo_centavos: Math.round(costo), pedidos_sin_costo: sinCosto,
      comision_pct: externo ? pct.get(canal) ?? null : null, comision_centavos: externo ? comision : 0, comision_fuente: fuente, comision_pendiente: externo && falta > 0,
      margen_centavos: comision == null || sinCosto ? null : Math.round(base - costo - comision) };
  });
}

/** Ventas realizadas en CSV (separador «;»), con celdas neutralizadas contra fórmulas de hoja de cálculo. */
export function celdaCsv(v: unknown): string {
  if (typeof v === "number") return Number.isFinite(v) ? v.toFixed(2) : "";
  if (v == null) return "";
  let t = String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
export async function exportarVentasCsv(r: Rango) {
  const [ventas, cfg, pct] = await Promise.all([ventasRealizadas(r), configDesglose(), contratos()]);
  const cab = ["numero", "fecha", "canal", "modalidad", "estado_pago", "ingreso_con_iva", "base_neta", "iva", "descuento_local", "aporte_plataforma", "costo_estimado", "costo_real", "comision", "comision_fuente"];
  const filas = ventas.map((f) => {
    const d = desgloseVenta(f, cfg), c = comisionDe(f, pct), est = costoEstimadoDe(f);
    const fecha = new Date(new Date(f.finalizado_en).getTime() - 5 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
    return [String(f.numero), fecha, f.canal, f.modalidad, f.estado_pago, d.ingreso / 100, d.base / 100, d.iva / 100, d.descuento_local / 100, d.aporte_plataforma / 100,
      est == null ? "falta" : est / 100, f.costo_real == null ? "falta" : f.costo_real / 100, c.centavos == null ? "falta" : c.centavos / 100, c.fuente].map(celdaCsv).join(";");
  });
  return [cab.join(";"), ...filas].join("\n") + "\n";
}

/** Liquidación de plataforma según su REPORTE oficial. Cada pedido se liquida una sola vez; puede ser parcial
 * (solo los identificadores externos del reporte). Neto esperado = precio de lista − descuento del local −
 * comisión − retenciones − otros cargos. El aporte de la plataforma a sus descuentos no se resta al local. */
export async function crearLiquidacion(tx: Tx, actor: Actor, d: { canal: "pedidosya" | "ubereats"; desde: string; hasta: string; venta_bruta_centavos?: number | null; comision_centavos: number;
  retenciones_centavos?: number; otros_cargos_centavos?: number; ids_externos?: string[] | null; notas?: string }) {
  exigir(actor, "finanzas.gestionar");
  const r = validarRango(d);
  if (!EXTERNOS.has(d.canal)) throw falla("VALIDACION", "Canal no válido.");
  const ent = (n: unknown) => n == null || (Number.isInteger(n) && (n as number) >= 0);
  if (!(Number.isInteger(d.comision_centavos) && d.comision_centavos > 0)) throw falla("VALIDACION", "Ingresa la comisión del reporte oficial de la plataforma.");
  if (!ent(d.retenciones_centavos) || !ent(d.otros_cargos_centavos) || !ent(d.venta_bruta_centavos)) throw falla("VALIDACION", "Importes del reporte no válidos.");
  const ids = d.ids_externos?.map((x) => String(x).trim()).filter(Boolean) ?? null;
  if (ids && (ids.length > 2000 || new Set(ids).size !== ids.length)) throw falla("VALIDACION", "Lista de pedidos del reporte no válida o con repetidos.");
  const peds = await q<{ id: string; id_externo: string; subtotal_centavos: string; descuento_centavos: string; descuento_financiado_por: string | null; liquidado: boolean; estado: string }>(
    `select p.id, p.id_externo, p.subtotal_centavos, p.descuento_centavos, p.descuento_financiado_por, p.estado,
            exists (select 1 from liquidacion_pedidos lp where lp.pedido_id = p.id) liquidado
     from pedidos p where p.canal = $1 and ${ids ? "p.id_externo = any($2::text[])" : `p.estado = 'finalizado' and ${enRango("p.finalizado_en", "$2", "$3")}`} for update`,
    ids ? [d.canal, ids] : [d.canal, r.desde, r.hasta], tx);
  if (ids) {
    const faltan = ids.filter((x) => !peds.some((p) => p.id_externo === x));
    if (faltan.length) throw falla("VALIDACION", `Pedidos del reporte que no existen en el sistema: ${faltan.slice(0, 10).join(", ")}. Regístralos por contingencia antes de liquidar.`);
    const ya = peds.filter((p) => p.liquidado);
    if (ya.length) throw falla("VALIDACION", `Pedidos ya liquidados: ${ya.map((p) => p.id_externo).slice(0, 10).join(", ")}.`);
    const abiertos = peds.filter((p) => p.estado !== "finalizado" && p.estado !== "cancelado");
    if (abiertos.length) throw falla("VALIDACION", `Pedidos aún abiertos: ${abiertos.map((p) => p.id_externo).slice(0, 10).join(", ")}.`);
  }
  const incluidos = peds.filter((p) => !p.liquidado && p.estado === "finalizado");
  if (!incluidos.length) throw falla("VALIDACION", "No hay pedidos finalizados sin liquidar para este reporte.");
  const bruto = incluidos.reduce((s, p) => s + Number(p.subtotal_centavos), 0);
  const dPlat = incluidos.filter((p) => p.descuento_financiado_por === "plataforma").reduce((s, p) => s + Number(p.descuento_centavos), 0);
  const dLocal = incluidos.filter((p) => p.descuento_financiado_por !== "plataforma").reduce((s, p) => s + Number(p.descuento_centavos), 0);
  const neto = bruto - dLocal - d.comision_centavos - (d.retenciones_centavos ?? 0) - (d.otros_cargos_centavos ?? 0);
  const diferencias = { venta_bruta_centavos: d.venta_bruta_centavos == null ? null : d.venta_bruta_centavos - bruto };
  const l = await q1<{ id: string }>(
    `insert into liquidaciones(canal, periodo_desde, periodo_hasta, venta_bruta_centavos, descuentos_plataforma_centavos, descuentos_local_centavos, comision_centavos, retenciones_centavos, otros_cargos_centavos,
       neto_esperado_centavos, notas, creado_por, venta_bruta_reportada_centavos, diferencias, parcial)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
    [d.canal, r.desde, r.hasta, bruto, dPlat, dLocal, d.comision_centavos, d.retenciones_centavos ?? 0, d.otros_cargos_centavos ?? 0, neto, (d.notas ?? "").slice(0, 300), actor.usuarioId,
      d.venta_bruta_centavos ?? null, JSON.stringify(diferencias), Boolean(ids)], tx);
  const reparto = repartir(d.comision_centavos, incluidos.map((p) => Number(p.subtotal_centavos)));
  for (const [k, p] of incluidos.entries()) await q("insert into liquidacion_pedidos(liquidacion_id, pedido_id, comision_centavos) values ($1,$2,$3)", [l!.id, p.id, reparto[k]], tx);
  await auditar(tx, actor, "finanzas.liquidacion", "liquidacion", l!.id, { canal: d.canal, pedidos: incluidos.length, bruto, neto, parcial: Boolean(ids), diferencias });
  return { id: l!.id, pedidos: incluidos.length, venta_bruta_centavos: bruto, aporte_plataforma_centavos: dPlat, descuentos_local_centavos: dLocal, neto_esperado_centavos: neto, diferencias };
}

export async function registrarPagoLiquidacion(tx: Tx, actor: Actor, id: string, d: { neto_recibido_centavos: number; recibido_en: string; referencia_bancaria: string }) {
  exigir(actor, "finanzas.gestionar");
  const l = await q1<{ neto_esperado_centavos: string; estado: string; canal: string }>("select * from liquidaciones where id=$1 for update", [id], tx);
  if (!l) throw falla("NO_ENCONTRADO", "Liquidación no encontrada.");
  if (l.estado !== "pendiente") throw falla("ESTADO", "La liquidación ya registró su pago.");
  if (!(Number.isInteger(d.neto_recibido_centavos) && d.neto_recibido_centavos >= 0)) throw falla("VALIDACION", "Monto no válido.");
  const estado = d.neto_recibido_centavos === Number(l.neto_esperado_centavos) ? "recibida" : "con_diferencia";
  await q("update liquidaciones set neto_recibido_centavos=$2, recibido_en=$3, referencia_bancaria=$4, estado=$5 where id=$1", [id, d.neto_recibido_centavos, d.recibido_en, d.referencia_bancaria.trim().slice(0, 40), estado], tx);
  await q(`update movimientos_bancarios set conciliado_con=$1, conciliado_en=now() where conciliado_con is null and upper(referencia)=upper($2) and monto_centavos=$3`, [`liquidacion:${id}`, d.referencia_bancaria.trim(), d.neto_recibido_centavos], tx);
  await auditar(tx, actor, "finanzas.liquidacion_pago", "liquidacion", id, { ...d, estado });
  return { estado, diferencia_centavos: d.neto_recibido_centavos - Number(l.neto_esperado_centavos) };
}

/** Importa un extracto bancario CSV (fecha;referencia;descripcion;monto). Las filas repetidas se ignoran. */
export async function importarExtracto(tx: Tx, actor: Actor, banco: string, csv: string) {
  exigir(actor, "finanzas.gestionar");
  if (csv.length > 500_000) throw falla("VALIDACION", "Archivo demasiado grande.");
  const filas = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let nuevas = 0, repetidas = 0;
  const errores: string[] = [];
  for (const [i, l] of filas.entries()) {
    if (i === 0 && /fecha/i.test(l)) continue;
    const [fecha, ref, desc, monto] = l.split(/[;,\t]/).map((x) => x?.trim());
    const cent = Math.round(Number(String(monto).replace(",", ".")) * 100);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? "") || !ref || !Number.isFinite(cent) || cent === 0) { errores.push(`Fila ${i + 1}: formato no válido`); continue; }
    const r = await q1<{ id: string }>("insert into movimientos_bancarios(banco, fecha, referencia, descripcion, monto_centavos) values ($1,$2,$3,$4,$5) on conflict do nothing returning id", [banco, fecha, ref.slice(0, 40), (desc ?? "").slice(0, 200), cent], tx);
    if (r) nuevas++; else repetidas++;
  }
  // conciliación automática con pagos por transferencia ya verificados
  const auto = await q<{ id: string }>(
    `update movimientos_bancarios m set conciliado_con = 'pago:' || pg.id, conciliado_en = now() from pagos pg
     where m.conciliado_con is null and m.banco = $1 and pg.metodo='transferencia' and pg.estado='confirmado' and pg.banco = m.banco and upper(pg.referencia_bancaria) = upper(m.referencia) and pg.monto_centavos = m.monto_centavos
     returning m.id`, [banco], tx);
  await auditar(tx, actor, "finanzas.importar_extracto", "banco", banco, { nuevas, repetidas, conciliadas: auto.length });
  return { nuevas, repetidas, conciliadas: auto.length, errores };
}

/** Transferencias confirmadas por caja que aún no aparecen en el extracto importado: deben revisarse. */
export async function pendientesConciliacion() {
  const sinExtracto = await q(`select pg.id, pg.banco, pg.referencia_bancaria, pg.fecha_abono, pg.monto_centavos, p.numero from pagos pg join pedidos p on p.id=pg.pedido_id
    where pg.metodo='transferencia' and pg.estado='confirmado' and not exists (select 1 from movimientos_bancarios m where m.conciliado_con = 'pago:' || pg.id) order by pg.fecha_abono desc limit 200`);
  const sinPago = await q("select * from movimientos_bancarios where conciliado_con is null order by fecha desc limit 200");
  return { pagos_sin_extracto: sinExtracto, movimientos_sin_conciliar: sinPago };
}
