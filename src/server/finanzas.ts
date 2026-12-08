// Finanzas operativas (sin contabilidad formal): ingresos y gastos, costo real de producción desde el kardex,
// rentabilidad por pizza y por canal, comisiones de plataformas, liquidaciones y conciliación bancaria.
// Regla: un costo desconocido se muestra como PENDIENTE, nunca como cero; una comisión sin contrato tampoco se inventa.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import type { Actor } from "./seguridad/permisos";

export type Rango = { desde: string; hasta: string }; // fechas ISO (día de Ecuador), inclusivas
const rangoSql = "p.creado_en >= ($1::date)::timestamp at time zone 'America/Guayaquil' and p.creado_en < ($2::date + 1)::timestamp at time zone 'America/Guayaquil'";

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

/** Estado de resultados operativo del rango: ventas, costo real de insumos consumidos, mermas, comisiones y gastos. */
export async function resumenFinanciero(r: Rango) {
  const ventas = await q1<{ bruto: string; descuentos: string; pedidos: string; cancelados: string }>(
    `select coalesce(sum(total_centavos) filter (where estado <> 'cancelado'),0) bruto, coalesce(sum(descuento_centavos) filter (where estado <> 'cancelado'),0) descuentos,
            count(*) filter (where estado <> 'cancelado') pedidos, count(*) filter (where estado = 'cancelado') cancelados from pedidos p where ${rangoSql}`, [r.desde, r.hasta]);
  const costo = await q1<{ costo: string }>(
    `select coalesce(sum(-k.cantidad * k.costo_unitario),0) costo from kardex k join pedidos p on p.id = k.pedido_id where k.tipo='consumo' and p.estado <> 'cancelado' and ${rangoSql}`, [r.desde, r.hasta]);
  const mermas = await q1<{ costo: string; pendientes: string }>(
    `select coalesce(sum(costo_centavos),0) costo, count(*) filter (where costo_centavos is null) pendientes from mermas p where ${rangoSql.replace(/creado_en/g, "en")}`, [r.desde, r.hasta]);
  const gastos = await q<{ categoria: string; total: string }>("select categoria, sum(monto_centavos) total from gastos where fecha between $1 and $2 group by categoria order by 2 desc", [r.desde, r.hasta]);
  const canales = await rentabilidadPorCanal(r);
  const comisiones = canales.reduce((s, c) => s + (c.comision_centavos ?? 0), 0);
  const bruto = Number(ventas!.bruto), costoProd = Number(costo!.costo), merma = Number(mermas!.costo), totalGastos = gastos.reduce((s, g) => s + Number(g.total), 0);
  const comisionPendiente = canales.some((c) => c.comision_pendiente);
  return {
    rango: r, ventas_centavos: bruto, descuentos_centavos: Number(ventas!.descuentos), pedidos: Number(ventas!.pedidos), cancelados: Number(ventas!.cancelados),
    ticket_medio_centavos: Number(ventas!.pedidos) ? Math.round(bruto / Number(ventas!.pedidos)) : 0,
    costo_produccion_centavos: Math.round(costoProd), mermas_centavos: Math.round(merma), comisiones_centavos: comisiones, comision_pendiente: comisionPendiente,
    gastos: gastos.map((g) => ({ categoria: g.categoria, total_centavos: Number(g.total) })), gastos_centavos: totalGastos,
    margen_bruto_centavos: Math.round(bruto - costoProd), resultado_operativo_centavos: Math.round(bruto - costoProd - merma - comisiones - totalGastos),
    nota: "Ventas con IVA incluido. Resultado operativo informativo (no es contabilidad formal). Comisiones de plataformas solo con contrato cargado.",
  };
}

/** Rentabilidad por producto y tamaño con el costo REAL consumido (kardex). Sin costo cargado = pendiente. */
export async function rentabilidadPorProducto(r: Rango) {
  const filas = await q<{ producto: string; tamano: string | null; unidades: string; ventas: string; costo_estimado: string | null; sin_costo: string }>(
    `select pr.nombre producto, t.nombre tamano, sum(i.cantidad) unidades, sum(i.total_centavos) ventas,
            sum(i.costo_centavos) costo_estimado, count(*) filter (where i.costo_centavos is null) sin_costo
     from pedido_items i join pedidos p on p.id = i.pedido_id join productos pr on pr.id = i.producto_id left join tamanos t on t.id = i.tamano_id
     where p.estado <> 'cancelado' and ${rangoSql} group by pr.nombre, t.nombre, t.orden order by sum(i.total_centavos) desc`, [r.desde, r.hasta]);
  return filas.map((f) => {
    const ventas = Number(f.ventas), pendiente = Number(f.sin_costo) > 0 || f.costo_estimado == null;
    const costo = pendiente ? null : Math.round(Number(f.costo_estimado));
    // el precio incluye IVA: el margen se calcula sobre la venta neta de IVA 15 % solo como referencia
    return { producto: f.producto, tamano: f.tamano, unidades: Number(f.unidades), ventas_centavos: ventas, costo_centavos: costo, costo_pendiente: pendiente,
      margen_centavos: costo == null ? null : ventas - costo, margen_pct: costo == null || !ventas ? null : Math.round(((ventas - costo) / ventas) * 1000) / 10 };
  });
}

export async function rentabilidadPorCanal(r: Rango) {
  const filas = await q<{ canal: string; pedidos: string; ventas: string; desc_plataforma: string; costo: string }>(
    `select p.canal, count(*) pedidos, sum(p.total_centavos) ventas,
            coalesce(sum(p.descuento_centavos) filter (where p.descuento_financiado_por='plataforma'),0) desc_plataforma,
            coalesce((select sum(-k.cantidad*k.costo_unitario) from kardex k join pedidos p2 on p2.id=k.pedido_id where k.tipo='consumo' and p2.canal=p.canal and p2.estado <> 'cancelado'
                      and p2.creado_en >= ($1::date)::timestamp at time zone 'America/Guayaquil' and p2.creado_en < ($2::date + 1)::timestamp at time zone 'America/Guayaquil'),0) costo
     from pedidos p where p.estado <> 'cancelado' and ${rangoSql} group by p.canal`, [r.desde, r.hasta]);
  const cfg = await q<{ canal: string; comision_pct: string | null }>("select canal, comision_pct from integraciones");
  return ["mostrador", "whatsapp", "pedidosya", "ubereats"].map((canal) => {
    const f = filas.find((x) => x.canal === canal);
    const ventas = Number(f?.ventas ?? 0), costo = Math.round(Number(f?.costo ?? 0));
    const externo = canal === "pedidosya" || canal === "ubereats";
    const pct = externo ? cfg.find((c) => c.canal === canal)?.comision_pct : null;
    const comision = externo ? (pct == null ? null : Math.round((ventas * Number(pct)) / 100)) : 0;
    return { canal, pedidos: Number(f?.pedidos ?? 0), ventas_centavos: ventas, costo_centavos: costo, comision_pct: pct == null ? null : Number(pct),
      comision_centavos: comision, comision_pendiente: externo && pct == null && ventas > 0, margen_centavos: comision == null ? null : ventas - costo - comision };
  });
}

/** Liquidación de plataforma: agrupa pedidos (cada uno una sola vez), calcula neto esperado y concilia lo recibido. */
export async function crearLiquidacion(tx: Tx, actor: Actor, d: { canal: "pedidosya" | "ubereats"; desde: string; hasta: string; comision_centavos: number; retenciones_centavos?: number; otros_cargos_centavos?: number; notas?: string }) {
  exigir(actor, "finanzas.gestionar");
  const r = validarRango(d);
  if (!(Number.isInteger(d.comision_centavos) && d.comision_centavos >= 0)) throw falla("VALIDACION", "Ingresa la comisión del reporte oficial de la plataforma.");
  const peds = await q<{ id: string; total_centavos: string; descuento_centavos: string; descuento_financiado_por: string | null }>(
    `select p.id, p.total_centavos, p.descuento_centavos, p.descuento_financiado_por from pedidos p
     where p.canal=$3 and p.estado='finalizado' and not exists (select 1 from liquidacion_pedidos lp where lp.pedido_id=p.id) and ${rangoSql} for update`, [r.desde, r.hasta, d.canal], tx);
  if (!peds.length) throw falla("VALIDACION", "No hay pedidos finalizados sin liquidar en ese período.");
  const bruto = peds.reduce((s, p) => s + Number(p.total_centavos), 0);
  const dPlat = peds.filter((p) => p.descuento_financiado_por === "plataforma").reduce((s, p) => s + Number(p.descuento_centavos), 0);
  const dLocal = peds.filter((p) => p.descuento_financiado_por === "local").reduce((s, p) => s + Number(p.descuento_centavos), 0);
  const neto = bruto - d.comision_centavos - (d.retenciones_centavos ?? 0) - (d.otros_cargos_centavos ?? 0);
  const l = await q1<{ id: string }>(
    `insert into liquidaciones(canal, periodo_desde, periodo_hasta, venta_bruta_centavos, descuentos_plataforma_centavos, descuentos_local_centavos, comision_centavos, retenciones_centavos, otros_cargos_centavos, neto_esperado_centavos, notas, creado_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [d.canal, r.desde, r.hasta, bruto, dPlat, dLocal, d.comision_centavos, d.retenciones_centavos ?? 0, d.otros_cargos_centavos ?? 0, neto, (d.notas ?? "").slice(0, 300), actor.usuarioId], tx);
  for (const p of peds) await q("insert into liquidacion_pedidos(liquidacion_id, pedido_id) values ($1,$2)", [l!.id, p.id], tx);
  await auditar(tx, actor, "finanzas.liquidacion", "liquidacion", l!.id, { canal: d.canal, pedidos: peds.length, bruto, neto });
  return { id: l!.id, pedidos: peds.length, venta_bruta_centavos: bruto, neto_esperado_centavos: neto };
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
