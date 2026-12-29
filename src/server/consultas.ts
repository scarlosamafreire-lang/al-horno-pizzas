// Lecturas para pantallas: cola única de pedidos, detalle, KDS, despacho y dashboard.
import { versionesPedido } from "./edicion";
import { devolucionesPedido, devolvible } from "./devoluciones";
import { q, q1 } from "./db";
import { falla } from "./errores";
import { calcularTiempo } from "./tracker";
import { resumenFinanciero, rentabilidadPorProducto, rentabilidadPorCanal, validarRango, type Rango } from "./finanzas";

export type FiltroPedidos = { estado?: string | null; canal?: string | null; modalidad?: string | null; vista?: "activos" | "hoy" | "todos" | "cocina" | "despacho" | null; buscar?: string | null };

const ACTIVOS = ["recibido", "pendiente_pago", "confirmado", "en_preparacion", "en_horno", "listo", "en_camino"];

export async function listaPedidos(f: FiltroPedidos) {
  const cond: string[] = [], p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); cond.push(sql.replace("?", `$${p.length}`)); };
  if (f.vista === "activos" || !f.vista) add("p.estado = any(?)", ACTIVOS);
  if (f.vista === "hoy") cond.push("p.creado_en >= (current_date at time zone 'America/Guayaquil')");
  if (f.vista === "cocina") add("p.estado = any(?)", ["en_preparacion", "en_horno"]);
  if (f.vista === "despacho") add("p.estado = any(?)", ["listo", "en_camino"]);
  if (f.estado) add("p.estado = ?", f.estado);
  if (f.canal) add("p.canal = ?", f.canal);
  if (f.modalidad) add("p.modalidad = ?", f.modalidad);
  if (f.buscar && /^\d{1,9}$/.test(f.buscar)) add("p.numero = ?", Number(f.buscar));
  const filas = await q<Record<string, unknown> & { id: string; comanda_emitida_en: Date | null; eta_min: number | null; eta_max: number | null; estado: string }>(
    `select p.id, p.numero, p.canal, p.modalidad, p.estado, p.estado_pago, p.estado_fiscal, p.cierre, p.mesa, p.referencia_retiro, p.hora_pactada, p.nombre_cliente,
            p.id_externo, p.ingreso_manual, p.mapeo_incompleto, p.total_centavos, p.creado_en, p.comanda_emitida_en, p.horno_en, p.eta_min, p.eta_max, p.listo_en, p.reserva_expira_en, p.version, p.repartidor,
            (select count(*) from trabajos_impresion t where t.pedido_id = p.id and t.estado in ('error','incierto'))::int impresion_problemas,
            (select count(*) from trabajos_impresion t where t.pedido_id = p.id and t.estado = 'pendiente')::int impresion_pendiente,
            exists (select 1 from pedido_eventos e where e.pedido_id = p.id and e.tipo in ('alerta_stock','alerta_mapeo')) alerta,
            (select string_agg(i.cantidad || '× ' || i.descripcion, ' · ' order by i.id) from pedido_items i where i.pedido_id = p.id) resumen
     from pedidos p ${cond.length ? `where ${cond.join(" and ")}` : ""} order by p.creado_en ${f.vista === "cocina" ? "asc" : "desc"} limit 300`, p);
  const ahora = new Date();
  return filas.map((x) => ({ ...x, tiempo: calcularTiempo(x, ahora) }));
}

export async function detallePedido(id: string) {
  const p = await q1<Record<string, unknown> & { id: string; comanda_emitida_en: Date | null; eta_min: number | null; eta_max: number | null; estado: string }>(
    "select p.*, c.nombre cliente_nombre, c.telefono cliente_telefono, c.tipo_identificacion cliente_tipo_identificacion, c.identificacion cliente_identificacion, c.email cliente_email, c.direccion cliente_direccion from pedidos p left join clientes c on c.id = p.cliente_id where p.id=$1", [id]);
  if (!p) throw falla("NO_ENCONTRADO", "Pedido no encontrado.");
  delete (p as Record<string, unknown>).tracker_hash;
  const [items, eventos, pagos, comprobantes, impresion, reservas] = await Promise.all([
    q("select i.*, t.nombre tamano, m.nombre masa from pedido_items i left join tamanos t on t.id=i.tamano_id left join masas m on m.id=i.masa_id where i.pedido_id=$1 order by i.id", [id]),
    q("select e.en, e.tipo, e.de, e.a, e.actor, e.detalle from pedido_eventos e where e.pedido_id=$1 order by e.en, e.id", [id]),
    q("select id, metodo, monto_centavos, recibido_centavos, estado, banco, referencia_bancaria, fecha_abono, comprobante_cliente_recibido, creado_en, motivo_rechazo from pagos where pedido_id=$1 order by creado_en", [id]),
    q("select id, cod_doc, estab, pto_emi, secuencial, clave_acceso, estado, importe_total_centavos, simulado, certificado_prueba, numero_autorizacion, fecha_autorizacion, comprador, mensajes, creado_en from comprobantes where pedido_id=$1 order by creado_en", [id]),
    q("select id, impresora_id, tipo, es_copia, copia_numero, estado, intentos, ultimo_error, motivo_copia, creado_en, impreso_en from trabajos_impresion where pedido_id=$1 order by creado_en", [id]),
    q("select r.cantidad, r.estado, r.expira_en, i.nombre, i.unidad from reservas r join insumos i on i.id=r.insumo_id where r.pedido_id=$1 order by i.nombre", [id]),
  ]);
  // consumo neto: lo consumido menos lo recuperado físicamente (devoluciones o modificaciones verificadas)
  const consumo = await q("select i.nombre, i.unidad, -sum(k.cantidad) cantidad, sum(-k.cantidad*k.costo_unitario) costo from kardex k join insumos i on i.id=k.insumo_id where k.pedido_id=$1 and k.tipo in ('consumo','recuperacion') group by i.nombre, i.unidad order by i.nombre", [id]);
  const [versiones, devoluciones, saldo, reembolsos, devolver] = await Promise.all([
    versionesPedido(id), devolucionesPedido(id),
    q1<{ total_centavos: string; cobrado_neto_centavos: string; devuelto_centavos: string }>("select * from pedido_saldos where pedido_id=$1", [id]),
    q("select r.metodo, r.monto_centavos, r.referencia, r.motivo, r.en, u.nombre usuario from reembolsos r join usuarios u on u.id = r.usuario_id where r.pedido_id=$1 order by r.en", [id]),
    p.estado === "finalizado" ? devolvible(id) : Promise.resolve(null),
  ]);
  const saldos = { total_centavos: Number(saldo?.total_centavos ?? 0), cobrado_neto_centavos: Number(saldo?.cobrado_neto_centavos ?? 0), devuelto_centavos: Number(saldo?.devuelto_centavos ?? 0),
    // positivo: falta cobrar; negativo: saldo a favor del cliente (descontando lo ya devuelto como devolución comercial)
    pendiente_centavos: Number(saldo?.total_centavos ?? 0) - Number(saldo?.devuelto_centavos ?? 0) - Number(saldo?.cobrado_neto_centavos ?? 0) };
  return { pedido: { ...p, tiene_tracker: Boolean((await q1<{ h: boolean }>("select tracker_hash is not null and tracker_revocado_en is null h from pedidos where id=$1", [id]))?.h) }, items, eventos, pagos, comprobantes, impresion, reservas, consumo, tiempo: calcularTiempo(p),
    versiones, devoluciones, saldos, reembolsos,
    devolvible: devolver ? devolver.lineas.map((l) => ({ item_id: l.id, descripcion: l.descripcion, cantidad: l.cantidad, disponible: l.disponible, neto_centavos: l.neto_centavos })) : null };
}

export async function datosCocina() {
  const pedidos = await listaPedidos({ vista: "cocina" });
  const ids = pedidos.map((p) => p.id);
  const items = ids.length ? await q<{ pedido_id: string; cantidad: number; descripcion: string; extras: { nombre: string }[]; notas: string }>("select pedido_id, cantidad, descripcion, extras, notas from pedido_items where pedido_id = any($1) order by id", [ids]) : [];
  const listos = await listaPedidos({ vista: "despacho" });
  // AHP-004: modificaciones que cocina aún no ha leído (revisión del pedido > revisión vista por cocina)
  const mods = ids.length ? await q<{ pedido_id: string; revision: number; revision_cocina: number; cambios: { tipo: string; descripcion: string; antes?: string; despues?: string }[]; motivo: string }>(
    `select v.pedido_id, v.revision, p.revision_cocina, v.cambios, v.motivo from pedido_versiones v join pedidos p on p.id = v.pedido_id
     where v.pedido_id = any($1) and v.revision > p.revision_cocina order by v.revision`, [ids]) : [];
  return { pedidos: pedidos.map((p) => {
    const m = mods.filter((x) => x.pedido_id === p.id);
    return { ...p, items: items.filter((i) => i.pedido_id === p.id), modificacion: m.length ? { revision: m[m.length - 1].revision, cambios: m.flatMap((x) => x.cambios ?? []), motivo: m.map((x) => x.motivo).join(" · ") } : null };
  }), listos: listos.filter((p) => p.estado === "listo").slice(0, 12) };
}

export async function panel(r: Partial<Rango>) {
  const rango = validarRango(r);
  const [fin, top, horas, tiempos, alertas, porCanal, porModalidad, rentCanal] = await Promise.all([
    resumenFinanciero(rango),
    rentabilidadPorProducto(rango),
    q(`select extract(hour from p.creado_en at time zone 'America/Guayaquil')::int hora, count(*)::int pedidos, sum(total_centavos)::bigint total
       from pedidos p where p.estado <> 'cancelado' and p.creado_en >= ($1::date)::timestamp at time zone 'America/Guayaquil' and p.creado_en < ($2::date + 1)::timestamp at time zone 'America/Guayaquil' group by 1 order by 1`, [rango.desde, rango.hasta]),
    q1<{ promedio: string | null; demorados: string; medidos: string }>(`select avg(extract(epoch from (listo_en - comanda_emitida_en))/60) promedio,
       count(*) filter (where extract(epoch from (listo_en - comanda_emitida_en))/60 > eta_max) demorados, count(*) medidos
       from pedidos p where listo_en is not null and comanda_emitida_en is not null and p.creado_en >= ($1::date)::timestamp at time zone 'America/Guayaquil' and p.creado_en < ($2::date + 1)::timestamp at time zone 'America/Guayaquil'`, [rango.desde, rango.hasta]),
    alertasOperativas(),
    q(`select canal, count(*)::int pedidos, coalesce(sum(total_centavos),0)::bigint total from pedidos p where estado <> 'cancelado' and p.creado_en >= ($1::date)::timestamp at time zone 'America/Guayaquil' and p.creado_en < ($2::date + 1)::timestamp at time zone 'America/Guayaquil' group by canal`, [rango.desde, rango.hasta]),
    q(`select modalidad, count(*)::int pedidos from pedidos p where estado <> 'cancelado' and p.creado_en >= ($1::date)::timestamp at time zone 'America/Guayaquil' and p.creado_en < ($2::date + 1)::timestamp at time zone 'America/Guayaquil' group by modalidad`, [rango.desde, rango.hasta]),
    rentabilidadPorCanal(rango),
  ]);
  const activos = await q<{ estado: string; n: number }>("select estado, count(*)::int n from pedidos where estado = any($1) group by estado", [ACTIVOS]);
  return {
    // «horas» y «por_canal» son PEDIDOS RECIBIDOS (actividad); «ventas_por_canal» son ventas realizadas (finalizadas)
    rango, finanzas: fin, top: top.slice(0, 8), horas, por_canal: porCanal, ventas_por_canal: rentCanal, por_modalidad: porModalidad, activos,
    tiempos: { promedio_min: tiempos?.promedio == null ? null : Math.round(Number(tiempos.promedio) * 10) / 10, demorados: Number(tiempos?.demorados ?? 0), medidos: Number(tiempos?.medidos ?? 0) },
    alertas,
  };
}

export async function alertasOperativas() {
  const [stock, vencidos, porVencer, impresion, transf, fiscal, demorados, externos] = await Promise.all([
    q("select codigo, nombre, unidad, existencia - reservado libre, stock_minimo from insumos where activo and existencia - reservado < stock_minimo order by nombre"),
    q("select l.codigo, i.nombre, l.disponible, i.unidad, l.caduca_en from lotes l join insumos i on i.id=l.insumo_id where l.disponible > 0 and l.caduca_en < current_date order by l.caduca_en"),
    q("select l.codigo, i.nombre, l.disponible, i.unidad, l.caduca_en from lotes l join insumos i on i.id=l.insumo_id where l.disponible > 0 and l.caduca_en between current_date and current_date + 3 order by l.caduca_en"),
    q("select t.id, t.impresora_id, t.tipo, t.estado, t.ultimo_error, p.numero from trabajos_impresion t left join pedidos p on p.id=t.pedido_id where t.estado in ('error','incierto') order by t.creado_en desc limit 20"),
    q("select id, numero, total_centavos, estado_pago, creado_en from pedidos where canal='whatsapp' and estado_pago in ('pendiente','por_verificar') and estado <> 'cancelado' order by creado_en"),
    q(`select id, numero, total_centavos, estado_fiscal from pedidos where estado_pago in ('pagado','pagado_plataforma') and estado_fiscal in ('pendiente','rechazado','incidencia') and estado <> 'cancelado' and creado_en < now() - interval '2 hours' order by creado_en limit 50`),
    q("select id, numero, eta_max, comanda_emitida_en from pedidos where estado in ('en_preparacion','en_horno') and comanda_emitida_en + (eta_max || ' minutes')::interval < now()"),
    q("select id, numero, canal, creado_en, mapeo_incompleto from pedidos where canal in ('pedidosya','ubereats') and estado='recibido' order by creado_en"),
  ]);
  return { stock_bajo: stock, lotes_vencidos: vencidos, lotes_por_vencer: porVencer, impresion, transferencias: transf, fiscal_pendiente: fiscal, demorados, externos_por_aceptar: externos };
}
