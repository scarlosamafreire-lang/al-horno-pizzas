// Facturación electrónica propia (esquema offline del SRI): secuencial atómico, XML 1.1.0, firma XAdES-BES,
// recepción y autorización, RIDE, reintentos con consulta previa y notas de crédito.
// En este entorno el transporte es SIMULADO (no contacta al SRI) y el certificado es de prueba: todo comprobante
// queda marcado "SIN VALIDEZ TRIBUTARIA". La transmisión real exige SRI_TRANSMISION_HABILITADA=si + certificado real,
// y producción además SRI_PRODUCCION_HABILITADA=si (autorización de Presidencia).
import { q, q1, transaccion, type Tx } from "../db";
import { falla } from "../errores";
import { auditar } from "../auditoria";
import { exigir } from "../guardias";
import { evento } from "../pedidos";
import type { Actor } from "../seguridad/permisos";
import { leerConfigFiscal, validarConfigFiscal, produccionPermitida, type ConfigFiscal } from "./configuracion";
import { firmador } from "./firma";
import { computeDocument, share } from "@/lib/sri/calc.js";
import { claveAcceso, codigoNumerico } from "@/lib/sri/clave.js";
import { buildXml, XML_DECLARATION } from "@/lib/sri/xml.js";
import { BUYER_ID_TYPES, CONSUMIDOR_FINAL } from "@/lib/sri/codes.js";
import { isCedula, isRuc, CONSUMER_FINAL_LIMIT } from "@/lib/sri/tax-id.js";
import { createSriClient } from "@/lib/sri/sri-ws.js";

export type CompradorEntrada = { tipo: "consumidor_final" | "cedula" | "ruc" | "pasaporte"; identificacion?: string; razon_social?: string; direccion?: string; email?: string };

export function validarComprador(c: CompradorEntrada, totalCentavos: number) {
  if (c.tipo === "consumidor_final") {
    if (totalCentavos > CONSUMER_FINAL_LIMIT * 100) throw falla("VALIDACION", `Ventas de más de USD ${CONSUMER_FINAL_LIMIT} requieren factura con datos del comprador (no consumidor final).`);
    return { tipo: BUYER_ID_TYPES.consumidor_final, razonSocial: CONSUMIDOR_FINAL.name, identificacion: CONSUMIDOR_FINAL.id, direccion: null, email: c.email ?? null, consumidorFinal: true };
  }
  const id = String(c.identificacion ?? "").replace(/[\s.-]/g, "").toUpperCase();
  if (c.tipo === "cedula" && !isCedula(id)) throw falla("VALIDACION", "Cédula no válida (10 dígitos con verificador).");
  if (c.tipo === "ruc" && !isRuc(id)) throw falla("VALIDACION", "RUC no válido.");
  if (c.tipo === "pasaporte" && !/^[A-Z0-9]{5,20}$/.test(id)) throw falla("VALIDACION", "Pasaporte no válido.");
  const nombre = (c.razon_social ?? "").trim();
  if (nombre.length < 3) throw falla("VALIDACION", "Nombre o razón social del comprador requerido.");
  if (c.email && (c.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email))) throw falla("VALIDACION", "Correo del comprador no válido.");
  return { tipo: BUYER_ID_TYPES[c.tipo], razonSocial: nombre.slice(0, 300), identificacion: id, direccion: c.direccion?.trim().slice(0, 300) || null, email: c.email ?? null, consumidorFinal: false };
}

const fechaEc = (d = new Date()) => { const e = new Date(d.getTime() - 5 * 3600_000); return `${String(e.getUTCDate()).padStart(2, "0")}/${String(e.getUTCMonth() + 1).padStart(2, "0")}/${e.getUTCFullYear()}`; };
const isoDeEc = (f: string) => { const [d, m, y] = f.split("/"); return `${y}-${m}-${d}`; };

async function siguienteSecuencial(tx: Tx, codDoc: string, cfg: ConfigFiscal) {
  await q("insert into secuenciales(cod_doc, estab, pto_emi, ambiente, siguiente) values ($1,$2,$3,$4,1) on conflict do nothing", [codDoc, cfg.estab, cfg.pto_emi, cfg.ambiente], tx);
  const r = await q1<{ s: string }>("update secuenciales set siguiente = siguiente + 1 where cod_doc=$1 and estab=$2 and pto_emi=$3 and ambiente=$4 returning siguiente - 1 s", [codDoc, cfg.estab, cfg.pto_emi, cfg.ambiente], tx);
  return Number(r!.s);
}

function emisor(cfg: ConfigFiscal) {
  return { ruc: cfg.ruc, razonSocial: cfg.razon_social, nombreComercial: cfg.nombre_comercial, dirMatriz: cfg.dir_matriz, dirEstablecimiento: cfg.dir_establecimiento, obligadoContabilidad: cfg.obligado_contabilidad, contribuyenteEspecial: null, agenteRetencion: null, leyendaRimpe: null };
}
/** Fotografía inmutable del emisor y su régimen en el momento de firmar (se guarda con el comprobante). */
function fotoEmisor(cfg: ConfigFiscal) {
  return { ...emisor(cfg), regimen: cfg.regimen, rimpe: false, ambiente: cfg.ambiente, estab: cfg.estab, ptoEmi: cfg.pto_emi, demo: cfg.demo, congelado_en: new Date().toISOString() };
}

/** Emisor de comprobantes antiguos sin fotografía: se lee del XML FIRMADO (nunca de la configuración actual). */
export function emisorDesdeXml(xml: string) {
  const tag = (t: string) => { const m = new RegExp(`<${t}>([^<]*)</${t}>`).exec(xml); return m ? m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'") : null; };
  return { ruc: tag("ruc"), razonSocial: tag("razonSocial"), nombreComercial: tag("nombreComercial"), dirMatriz: tag("dirMatriz"), dirEstablecimiento: tag("dirEstablecimiento"),
    obligadoContabilidad: tag("obligadoContabilidad"), contribuyenteEspecial: null, agenteRetencion: null, leyendaRimpe: null, origen: "xml_firmado" };
}

/** Comprobación previa a CUALQUIER intento de red: falla cerrada si la transmisión real no está autorizada. */
export function exigirTransmisionReal(c: { simulado: boolean; certificado_prueba: boolean; ambiente: string }, env = process.env) {
  if (c.simulado) return;
  if (env.SRI_TRANSMISION_HABILITADA !== "si") throw falla("DESACTIVADO", "Transmisión al SRI desactivada: el comprobante queda firmado y pendiente; no se contactó al SRI.");
  if (c.certificado_prueba) throw falla("DESACTIVADO", "Un comprobante firmado con certificado de prueba nunca se transmite como real.");
  if (c.ambiente === "2" && env.SRI_PRODUCCION_HABILITADA !== "si") throw falla("DESACTIVADO", "Producción SRI bloqueada.");
  if (!env.SRI_P12_B64 || !env.SRI_P12_PASSWORD) throw falla("DESACTIVADO", "No hay certificado de firma configurado (credenciales revocadas o ausentes).");
}

async function configLista(tx: Tx) {
  const cfg = await leerConfigFiscal(tx);
  if (!cfg) throw falla("ESTADO", "Configura los datos tributarios antes de facturar.");
  const errs = validarConfigFiscal(cfg);
  if (errs.length) throw falla("ESTADO", `Configuración tributaria incompleta: ${errs.join(" ")}`);
  if (cfg.ambiente === "2" && !produccionPermitida()) throw falla("DESACTIVADO", "Producción SRI bloqueada.");
  return cfg;
}

/** Crea y firma la factura del pedido (un solo documento vigente por pedido). La transmisión va aparte. */
export async function crearFactura(tx: Tx, actor: Actor, pedidoId: string, comprador: CompradorEntrada) {
  exigir(actor, "facturacion.emitir");
  const cfg = await configLista(tx);
  const p = await q1<{ id: string; numero: number; estado: string; estado_pago: string; total_centavos: string; descuento_centavos: string; envio_centavos: string; canal: string }>("select * from pedidos where id=$1 for update", [pedidoId], tx);
  if (!p) throw falla("NO_ENCONTRADO", "Pedido no encontrado.");
  if (p.estado === "cancelado") throw falla("ESTADO", "No se factura un pedido cancelado.");
  if (!["pagado", "pagado_plataforma"].includes(p.estado_pago)) throw falla("ESTADO", "La factura se emite sobre una venta cobrada.");
  const vigente = await q1<{ id: string }>("select id from comprobantes where pedido_id=$1 and cod_doc='01' and estado not in ('devuelto','no_autorizado','anulado_nc')", [pedidoId], tx);
  if (vigente) throw falla("CONFLICTO", "El pedido ya tiene una factura vigente (reimprime su RIDE, no emitas otra).");
  const comp = validarComprador(comprador, Number(p.total_centavos));
  const items = await q<{ descripcion: string; cantidad: number; total_centavos: string; iva_codigo: string; codigo: string; extras: { nombre: string; incluido?: boolean }[] }>(
    "select i.descripcion, i.cantidad, i.total_centavos, i.iva_codigo, pr.codigo, i.extras from pedido_items i join productos pr on pr.id = i.producto_id where i.pedido_id=$1 order by i.id", [pedidoId], tx);
  if (!items.length) throw falla("ESTADO", "El pedido no tiene líneas facturables.");
  const descuentos: number[] = share(Number(p.descuento_centavos), items.map((i) => Number(i.total_centavos)));
  const lineas = items.map((i, k) => ({
    code: i.codigo, description: [i.descripcion, ...(i.extras ?? []).filter((e) => !e.incluido).map((e) => `+${e.nombre}`)].join(" ").slice(0, 300),
    quantity: i.cantidad, gross: Number(i.total_centavos) / 100, discount: descuentos[k] / 100, ivaCode: i.iva_codigo,
  }));
  if (Number(p.envio_centavos) > 0) lineas.push({ code: "SRV-ENVIO", description: "Servicio de entrega a domicilio", quantity: 1, gross: Number(p.envio_centavos) / 100, discount: 0, ivaCode: cfg.iva_envio });
  const totales = computeDocument(lineas.map((l) => ({ ...l, unit: 0 })), { priceIncludesIva: cfg.precios_incluyen_iva });
  const pagos = await q<{ metodo: keyof ConfigFiscal["formas_pago"]; total: string }>("select metodo, sum(monto_centavos) total from pagos where pedido_id=$1 and estado='confirmado' group by metodo", [pedidoId], tx);
  const pagosDoc = p.estado_pago === "pagado_plataforma" ? [{ formaPago: cfg.formas_pago.plataforma, total: totales.importeTotal }]
    : pagos.map((x) => ({ formaPago: cfg.formas_pago[x.metodo], total: (Number(x.total) / 100).toFixed(2) }));
  const secuencial = await siguienteSecuencial(tx, "01", cfg);
  const fecha = fechaEc();
  const clave = claveAcceso({ fecha, codDoc: "01", ruc: cfg.ruc, ambiente: cfg.ambiente, estab: cfg.estab, ptoEmi: cfg.pto_emi, secuencial, codigoNumerico: codigoNumerico() });
  const doc = {
    codDoc: "01", ambiente: cfg.ambiente, claveAcceso: clave, estab: cfg.estab, ptoEmi: cfg.pto_emi, secuencial: String(secuencial).padStart(9, "0"), fechaEmision: fecha,
    emisor: emisor(cfg), comprador: comp, totales, pagos: pagosDoc,
    infoAdicional: [{ name: "Pedido", value: `#${p.numero}` }, { name: "Canal", value: p.canal }, ...(comp.email ? [{ name: "Email", value: comp.email }] : [])],
  };
  const f = await firmador();
  const simulado = process.env.SRI_TRANSMISION_HABILITADA !== "si";
  if (!simulado && f.prueba) throw falla("DESACTIVADO", "No hay certificado real: no se emite un comprobante real firmado con certificado de prueba.");
  const firmado = XML_DECLARATION + (await f.sign(buildXml(doc)));
  const c = await q1<{ id: string }>(
    `insert into comprobantes(pedido_id, cod_doc, estab, pto_emi, secuencial, ambiente, clave_acceso, fecha_emision, comprador, totales, importe_total_centavos, estado, xml_firmado, simulado, certificado_prueba, creado_por, emisor)
     values ($1,'01',$2,$3,$4,$5,$6,$7,$8,$9,$10,'firmado',$11,$12,$13,$14,$15) returning id`,
    [pedidoId, cfg.estab, cfg.pto_emi, secuencial, cfg.ambiente, clave, isoDeEc(fecha), JSON.stringify(comp), JSON.stringify({ ...totales, pagos: pagosDoc, infoAdicional: doc.infoAdicional }), totales.cents.importe, firmado, simulado || f.prueba, f.prueba, actor.usuarioId, JSON.stringify(fotoEmisor(cfg))], tx);
  await q("update pedidos set estado_fiscal='emitido', version=version+1 where id=$1", [pedidoId], tx);
  if (totales.cents.importe !== Number(p.total_centavos)) await evento(tx, pedidoId, "alerta_fiscal", actor, null, null, `Diferencia de redondeo IVA: ${totales.roundingDiff}`);
  await evento(tx, pedidoId, "factura_firmada", actor, null, null, `Factura ${cfg.estab}-${cfg.pto_emi}-${String(secuencial).padStart(9, "0")}${simulado ? " (simulada)" : ""}`);
  await auditar(tx, actor, "fiscal.factura_crear", "comprobante", c!.id, { pedido_id: pedidoId, secuencial, clave });
  return { id: c!.id, clave_acceso: clave, secuencial };
}

type Transporte = { enviar(xml: string): Promise<{ kind: string; mensajes: unknown[]; detalle?: string }>; autorizacion(clave: string): Promise<{ kind: string; mensajes: unknown[]; numeroAutorizacion?: string; fechaAutorizacion?: string }> };

/** Transporte SIMULADO: responde como el SRI según el modo configurado; jamás sale a la red. */
export async function transporteSimulado(tx: Tx): Promise<Transporte> {
  const r = await q1<{ valor: string }>("select valor #>> '{}' valor from configuracion where clave='sri_simulacion'", [], tx);
  const modo = r?.valor ?? "autoriza";
  return {
    async enviar() {
      if (modo === "sin_conexion") return { kind: "error_comunicacion", detalle: "Simulación: sin conexión con el SRI", mensajes: [] };
      if (modo === "devuelve") return { kind: "devuelta", mensajes: [{ identificador: "35", mensaje: "ARCHIVO NO CUMPLE ESTRUCTURA XML (simulado)", tipo: "ERROR" }] };
      return { kind: "recibida", mensajes: [] };
    },
    async autorizacion(clave: string) {
      if (modo === "sin_conexion") return { kind: "error_comunicacion", mensajes: [] };
      if (modo === "rechaza") return { kind: "no_autorizado", mensajes: [{ identificador: "52", mensaje: "ERROR EN DIFERENCIAS (simulado)", tipo: "ERROR" }] };
      return { kind: "autorizado", numeroAutorizacion: clave, fechaAutorizacion: new Date().toISOString(), mensajes: [{ identificador: "60", mensaje: "SIMULACIÓN LOCAL: SIN VALIDEZ TRIBUTARIA", tipo: "ADVERTENCIA" }] };
    },
  };
}

/**
 * Envía o consulta un comprobante. Si un intento previo no tuvo respuesta, primero CONSULTA la autorización
 * (el SRI pudo haberlo recibido) y solo reenvía si no existe registro. Nunca emite un secuencial nuevo.
 */
export async function transmitir(actor: Actor, comprobanteId: string) {
  exigir(actor, "facturacion.emitir");
  return transaccion(async (tx) => {
    const c = await q1<{ id: string; pedido_id: string | null; estado: string; clave_acceso: string; xml_firmado: string; intentos: number; simulado: boolean; ambiente: string; cod_doc: string }>("select * from comprobantes where id=$1 for update", [comprobanteId], tx);
    if (!c) throw falla("NO_ENCONTRADO", "Comprobante no encontrado.");
    if (!["firmado", "enviado", "recibido", "en_proceso", "error_envio"].includes(c.estado)) return { estado: c.estado };
    // se revisa en CADA intento: si la integración se desactivó o se revocaron credenciales, no hay red
    exigirTransmisionReal(c as typeof c & { certificado_prueba: boolean });
    const t: Transporte = c.simulado ? await transporteSimulado(tx) : createSriClient({ ambiente: c.ambiente as "1" | "2", allowProduction: produccionPermitida() });
    let r: { kind: string; mensajes: unknown[]; numeroAutorizacion?: string; fechaAutorizacion?: string; detalle?: string };
    const yaIntentado = c.intentos > 0 || c.estado !== "firmado";
    r = yaIntentado ? await t.autorizacion(c.clave_acceso) : { kind: "sin_registro", mensajes: [] };
    if (r.kind === "sin_registro") {
      const env = await t.enviar(c.xml_firmado);
      if (env.kind === "devuelta" || env.kind === "secuencial_registrado") r = env;
      else if (env.kind === "error_comunicacion" || env.kind === "respuesta_desconocida") r = env;
      else r = await t.autorizacion(c.clave_acceso);
    }
    const mapa: Record<string, string> = { autorizado: "autorizado", no_autorizado: "no_autorizado", devuelta: "devuelto", secuencial_registrado: "devuelto", en_proceso: "en_proceso", sin_registro: "recibido", recibida: "recibido", error_comunicacion: "error_envio", respuesta_desconocida: "error_envio", respuesta_incompleta: "error_envio" };
    let nuevo = mapa[r.kind] ?? "error_envio";
    if (nuevo === "autorizado" && c.simulado) nuevo = "autorizado_simulado"; // la simulación nunca equivale a autorización del SRI
    await q(`update comprobantes set estado=$2, intentos=intentos+1, mensajes=$3, numero_autorizacion=coalesce($4, numero_autorizacion), fecha_autorizacion=coalesce($5::timestamptz, fecha_autorizacion) where id=$1`,
      [c.id, nuevo, JSON.stringify(r.mensajes ?? []), r.numeroAutorizacion ?? null, r.fechaAutorizacion ?? null], tx);
    if (c.pedido_id && c.cod_doc === "01") {
      const ef = nuevo === "autorizado" ? "autorizado" : nuevo === "autorizado_simulado" ? "simulado" : ["devuelto", "no_autorizado"].includes(nuevo) ? "rechazado" : "emitido";
      await q("update pedidos set estado_fiscal=$2, version=version+1 where id=$1", [c.pedido_id, ef], tx);
      await evento(tx, c.pedido_id, "fiscal", actor, null, ef, `SRI${c.simulado ? " (simulado)" : ""}: ${nuevo}`);
    }
    await auditar(tx, actor, "fiscal.transmitir", "comprobante", c.id, { resultado: r.kind, simulado: c.simulado });
    return { estado: nuevo, mensajes: r.mensajes };
  });
}

/** Nota de crédito total sobre una factura AUTORIZADA a comprador identificado (no admite consumidor final). */
export async function crearNotaCredito(tx: Tx, actor: Actor, facturaId: string, motivo: string) {
  exigir(actor, "facturacion.emitir");
  if (!motivo || motivo.trim().length < 5) throw falla("VALIDACION", "Indica el motivo de la nota de crédito.");
  const cfg = await configLista(tx);
  const f = await q1<{ id: string; pedido_id: string; estado: string; comprador: { consumidorFinal: boolean }; totales: { detalles: { codigoPrincipal: string; descripcion: string; cantidad: number; precioTotalSinImpuesto: string; descuento: string; impuestos: { codigoPorcentaje: string; tarifa: string }[] }[] }; estab: string; pto_emi: string; secuencial: string; fecha_emision: Date; simulado: boolean }>(
    "select * from comprobantes where id=$1 and cod_doc='01' for update", [facturaId], tx);
  if (!f) throw falla("NO_ENCONTRADO", "Factura no encontrada.");
  if (f.estado !== "autorizado" && !(f.estado === "autorizado_simulado" && f.simulado)) throw falla("ESTADO", "Solo se emite nota de crédito sobre una factura autorizada.");
  if (f.comprador.consumidorFinal) throw falla("VALIDACION", "Una factura a «consumidor final» no se anula ni admite nota de crédito (Res. NAC-DGERCGC25-00000014, art. 3, último inciso, vigente desde el 01-01-2026 por Res. NAC-DGERCGC25-00000017). Registra la devolución como movimiento interno de caja.");
  const ya = await q1<{ id: string }>("select id from comprobantes where documento_modificado_id=$1 and estado not in ('devuelto','no_autorizado')", [facturaId], tx);
  if (ya) throw falla("CONFLICTO", "La factura ya tiene una nota de crédito.");
  // devolución total: la nota de crédito replica exactamente las líneas, bases e IVA de la factura autorizada
  const totales = f.totales as unknown as { cents: { importe: number } } & Record<string, unknown>;
  const comp = (await q1<{ comprador: unknown }>("select comprador from comprobantes where id=$1", [facturaId], tx))!.comprador;
  const secuencial = await siguienteSecuencial(tx, "04", cfg);
  const fecha = fechaEc();
  const clave = claveAcceso({ fecha, codDoc: "04", ruc: cfg.ruc, ambiente: cfg.ambiente, estab: cfg.estab, ptoEmi: cfg.pto_emi, secuencial, codigoNumerico: codigoNumerico() });
  const fe = new Date(f.fecha_emision);
  const doc = { codDoc: "04", ambiente: cfg.ambiente, claveAcceso: clave, estab: cfg.estab, ptoEmi: cfg.pto_emi, secuencial: String(secuencial).padStart(9, "0"), fechaEmision: fecha, emisor: emisor(cfg), comprador: comp, totales,
    sustento: { codDoc: "01", numero: `${f.estab}-${f.pto_emi}-${String(f.secuencial).padStart(9, "0")}`, fechaEmision: `${String(fe.getUTCDate()).padStart(2, "0")}/${String(fe.getUTCMonth() + 1).padStart(2, "0")}/${fe.getUTCFullYear()}` }, motivo: motivo.trim() };
  const fm = await firmador();
  if (!f.simulado && fm.prueba) throw falla("DESACTIVADO", "No hay certificado real para la nota de crédito.");
  const firmado = XML_DECLARATION + (await fm.sign(buildXml(doc)));
  const c = await q1<{ id: string }>(
    `insert into comprobantes(pedido_id, cod_doc, estab, pto_emi, secuencial, ambiente, clave_acceso, fecha_emision, comprador, totales, importe_total_centavos, estado, xml_firmado, simulado, certificado_prueba, documento_modificado_id, motivo, creado_por, emisor)
     values ($1,'04',$2,$3,$4,$5,$6,$7,$8,$9,$10,'firmado',$11,$12,$13,$14,$15,$16,$17) returning id`,
    [f.pedido_id, cfg.estab, cfg.pto_emi, secuencial, cfg.ambiente, clave, isoDeEc(fecha), JSON.stringify(comp), JSON.stringify({ ...totales, sustento: doc.sustento }), totales.cents.importe, firmado, f.simulado || fm.prueba, fm.prueba, facturaId, motivo.trim(), actor.usuarioId, JSON.stringify(fotoEmisor(cfg))], tx);
  await auditar(tx, actor, "fiscal.nota_credito", "comprobante", c!.id, { factura: facturaId, motivo });
  return { id: c!.id };
}

/** Línea devuelta para una nota de crédito parcial: valores CON IVA en centavos, como en la factura. */
export type LineaNc = { codigo: string; descripcion: string; cantidad: number; bruto_centavos: number; descuento_centavos: number; iva_codigo: string };

/**
 * Nota de crédito PARCIAL (AHP-004 §4): solo las líneas devueltas, con su parte del descuento. Varias notas parciales
 * pueden modificar la misma factura mientras su suma no supere el importe facturado. Mismas reglas que la total:
 * factura autorizada (o autorizada en simulación) y comprador identificado. La transmisión va aparte (simulada).
 */
export async function crearNotaCreditoParcial(tx: Tx, actor: Actor, facturaId: string, motivo: string, lineas: LineaNc[], envioCentavos = 0) {
  exigir(actor, "facturacion.emitir");
  if (!motivo || motivo.trim().length < 5) throw falla("VALIDACION", "Indica el motivo de la nota de crédito.");
  if (!lineas.length && !envioCentavos) throw falla("VALIDACION", "La nota de crédito no tiene líneas.");
  const cfg = await configLista(tx);
  const f = await q1<{ id: string; pedido_id: string; estado: string; comprador: { consumidorFinal: boolean }; estab: string; pto_emi: string; secuencial: string; fecha_emision: Date; simulado: boolean; importe_total_centavos: string }>(
    "select * from comprobantes where id=$1 and cod_doc='01' for update", [facturaId], tx);
  if (!f) throw falla("NO_ENCONTRADO", "Factura no encontrada.");
  if (f.estado !== "autorizado" && !(f.estado === "autorizado_simulado" && f.simulado)) throw falla("ESTADO", "Solo se emite nota de crédito sobre una factura autorizada.");
  if (f.comprador.consumidorFinal) throw falla("VALIDACION", "Una factura a «consumidor final» no admite nota de crédito; la devolución se registra como movimiento interno de caja.");
  const previas = await q1<{ t: string }>("select coalesce(sum(importe_total_centavos),0) t from comprobantes where documento_modificado_id=$1 and estado not in ('devuelto','no_autorizado')", [facturaId], tx);
  const det = lineas.map((l) => ({ code: l.codigo, description: l.descripcion.slice(0, 300), quantity: l.cantidad, gross: l.bruto_centavos / 100, discount: l.descuento_centavos / 100, ivaCode: l.iva_codigo, unit: 0 }));
  if (envioCentavos > 0) det.push({ code: "SRV-ENVIO", description: "Servicio de entrega a domicilio", quantity: 1, gross: envioCentavos / 100, discount: 0, ivaCode: cfg.iva_envio, unit: 0 });
  const totales = computeDocument(det, { priceIncludesIva: cfg.precios_incluyen_iva });
  if (Number(previas!.t) + totales.cents.importe > Number(f.importe_total_centavos)) throw falla("VALIDACION", "Las notas de crédito superarían el importe de la factura.");
  const comp = (await q1<{ comprador: unknown }>("select comprador from comprobantes where id=$1", [facturaId], tx))!.comprador;
  const secuencial = await siguienteSecuencial(tx, "04", cfg);
  const fecha = fechaEc();
  const clave = claveAcceso({ fecha, codDoc: "04", ruc: cfg.ruc, ambiente: cfg.ambiente, estab: cfg.estab, ptoEmi: cfg.pto_emi, secuencial, codigoNumerico: codigoNumerico() });
  const fe = new Date(f.fecha_emision);
  const sustento = { codDoc: "01", numero: `${f.estab}-${f.pto_emi}-${String(f.secuencial).padStart(9, "0")}`, fechaEmision: `${String(fe.getUTCDate()).padStart(2, "0")}/${String(fe.getUTCMonth() + 1).padStart(2, "0")}/${fe.getUTCFullYear()}` };
  const doc = { codDoc: "04", ambiente: cfg.ambiente, claveAcceso: clave, estab: cfg.estab, ptoEmi: cfg.pto_emi, secuencial: String(secuencial).padStart(9, "0"), fechaEmision: fecha, emisor: emisor(cfg), comprador: comp, totales, sustento, motivo: motivo.trim() };
  const fm = await firmador();
  if (!f.simulado && fm.prueba) throw falla("DESACTIVADO", "No hay certificado real para la nota de crédito.");
  const firmado = XML_DECLARATION + (await fm.sign(buildXml(doc)));
  const c = await q1<{ id: string }>(
    `insert into comprobantes(pedido_id, cod_doc, estab, pto_emi, secuencial, ambiente, clave_acceso, fecha_emision, comprador, totales, importe_total_centavos, estado, xml_firmado, simulado, certificado_prueba, documento_modificado_id, motivo, creado_por, emisor)
     values ($1,'04',$2,$3,$4,$5,$6,$7,$8,$9,$10,'firmado',$11,$12,$13,$14,$15,$16,$17) returning id`,
    [f.pedido_id, cfg.estab, cfg.pto_emi, secuencial, cfg.ambiente, clave, isoDeEc(fecha), JSON.stringify(comp), JSON.stringify({ ...totales, sustento }), totales.cents.importe, firmado, f.simulado || fm.prueba, fm.prueba, facturaId, motivo.trim(), actor.usuarioId, JSON.stringify(fotoEmisor(cfg))], tx);
  await evento(tx, f.pedido_id, "nota_credito_firmada", actor, null, null, `Nota de crédito ${cfg.estab}-${cfg.pto_emi}-${String(secuencial).padStart(9, "0")} por $${(totales.cents.importe / 100).toFixed(2)}${f.simulado ? " (simulada)" : ""}`);
  await auditar(tx, actor, "fiscal.nota_credito_parcial", "comprobante", c!.id, { factura: facturaId, motivo, importe: totales.cents.importe });
  return { id: c!.id, importe_centavos: totales.cents.importe as number };
}

/** Modelo para el RIDE (PDF) a partir de lo almacenado. */
export async function modeloRide(id: string) {
  const c = await q1<{ cod_doc: string; ambiente: string; clave_acceso: string; estab: string; pto_emi: string; secuencial: string; fecha_emision: Date; comprador: unknown; totales: { pagos?: unknown[]; infoAdicional?: unknown[]; sustento?: unknown }; estado: string; numero_autorizacion: string | null; fecha_autorizacion: Date | null; simulado: boolean; certificado_prueba: boolean; motivo: string | null; emisor: Record<string, unknown> | null; xml_firmado: string }>("select * from comprobantes where id=$1", [id]);
  if (!c) return null;
  // el emisor sale de la fotografía guardada al firmar o del XML firmado; NUNCA de la configuración vigente
  const emisorDoc = c.emisor ?? emisorDesdeXml(c.xml_firmado);
  const fe = new Date(c.fecha_emision);
  return {
    doc: { codDoc: c.cod_doc, ambiente: c.ambiente, claveAcceso: c.clave_acceso, estab: c.estab, ptoEmi: c.pto_emi, secuencial: String(c.secuencial).padStart(9, "0"),
      fechaEmision: `${String(fe.getUTCDate()).padStart(2, "0")}/${String(fe.getUTCMonth() + 1).padStart(2, "0")}/${fe.getUTCFullYear()}`, emisor: emisorDoc, comprador: c.comprador, totales: c.totales,
      pagos: c.totales.pagos ?? [], infoAdicional: c.totales.infoAdicional ?? [], sustento: c.totales.sustento, motivo: c.motivo },
    auth: { estado: c.estado === "autorizado_simulado" ? "autorizado" : c.estado, numeroAutorizacion: c.numero_autorizacion ?? undefined, fechaAutorizacion: c.fecha_autorizacion?.toISOString(), simulado: c.simulado || c.certificado_prueba },
  };
}
