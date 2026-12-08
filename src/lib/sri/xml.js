// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (src/einvoice/xml.js) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// XML of the SRI's electronic documents, built in the exact element order of the official XSDs
// (docs/facturacion/xsd/, downloaded from sri.gob.ec; see docs/facturacion/fuentes-oficiales.md).
//
// The output is ALREADY in canonical form (W3C C14N 1.0): no XML declaration inside the signed element, no
// self-closing tags, attributes in lexicographic order, no whitespace between elements and C14N escaping. That makes
// the digest of the document the digest of this exact string, and lets the signature be verified by any standard
// XML-DSig implementation (the tests verify it with xmlsec1, which is independent from this code).
import { DOC_TYPES } from './codes.js';

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
/** Text for an element: one line (the XSDs forbid line breaks), C14N escaping. */
export const escText = (v) => String(v).replace(CONTROL, '').replace(/[\r\n\t]+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escAttr = (v) => String(v).replace(CONTROL, '').replace(/[\r\n\t]+/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * el('a', [children], { attr }) or el('a', 'text'). null / undefined / '' children (and elements whose value is null)
 * are left out: that is how optional XSD elements are omitted.
 */
export function el(name, content, attrs) {
  const a = attrs ? Object.keys(attrs).filter((k) => attrs[k] != null).sort().map((k) => ` ${k}="${escAttr(attrs[k])}"`).join('') : '';
  if (content == null) return '';
  if (Array.isArray(content)) { const inner = content.filter((c) => c != null && c !== '').join(''); return `<${name}${a}>${inner}</${name}>`; }
  const t = String(content).trim();
  if (t === '') return '';
  return `<${name}${a}>${escText(t)}</${name}>`;
}
const opt = (name, v) => (v == null || v === '' ? null : el(name, v));

/** Cuts a text to an XSD maximum (after trimming), keeping whole characters. */
export const cut = (v, max) => [...String(v ?? '').replace(CONTROL, '').replace(/[\r\n\t]+/g, ' ').trim()].slice(0, max).join('');

function infoTributaria(d) {
  const e = d.emisor;
  return el('infoTributaria', [
    el('ambiente', d.ambiente), el('tipoEmision', '1'), el('razonSocial', cut(e.razonSocial, 300)), opt('nombreComercial', cut(e.nombreComercial, 300)),
    el('ruc', e.ruc), el('claveAcceso', d.claveAcceso), el('codDoc', d.codDoc), el('estab', d.estab), el('ptoEmi', d.ptoEmi), el('secuencial', d.secuencial),
    el('dirMatriz', cut(e.dirMatriz, 300)), opt('agenteRetencion', e.agenteRetencion), opt('contribuyenteRimpe', e.leyendaRimpe),
  ]);
}

const commonHead = (d) => [el('fechaEmision', d.fechaEmision), opt('dirEstablecimiento', cut(d.emisor.dirEstablecimiento, 300))];
const impuestoXml = (i, { tarifa = true } = {}) => el('impuesto', [el('codigo', i.codigo), el('codigoPorcentaje', i.codigoPorcentaje), tarifa ? el('tarifa', i.tarifa) : null, el('baseImponible', i.baseImponible), el('valor', i.valor)]);
const totalImpuestoXml = (t) => el('totalImpuesto', [el('codigo', t.codigo), el('codigoPorcentaje', t.codigoPorcentaje), el('baseImponible', t.baseImponible), el('tarifa', t.tarifa), el('valor', t.valor)]);
const infoAdicional = (fields) => {
  const list = (fields ?? []).filter((f) => f && f.value != null && String(f.value).trim() !== '').slice(0, 15);
  return list.length ? el('infoAdicional', list.map((f) => el('campoAdicional', cut(f.value, 300), { nombre: cut(f.name, 300) }))) : null;
};
const comprador = (d) => [el('tipoIdentificacionComprador', d.comprador.tipo), el('razonSocialComprador', cut(d.comprador.razonSocial, 300)), el('identificacionComprador', d.comprador.identificacion)];
const qty = (n) => { const s = Number(n).toFixed(6).replace(/0+$/, '').replace(/\.$/, ''); return s.includes('.') ? s : `${s}.00`; };

/** Factura 1.1.0. */
function factura(d) {
  const t = d.totales;
  return el('factura', [
    infoTributaria(d),
    el('infoFactura', [
      ...commonHead(d), opt('contribuyenteEspecial', d.emisor.contribuyenteEspecial), opt('obligadoContabilidad', d.emisor.obligadoContabilidad),
      el('tipoIdentificacionComprador', d.comprador.tipo), opt('guiaRemision', d.guiaRemision), el('razonSocialComprador', cut(d.comprador.razonSocial, 300)),
      el('identificacionComprador', d.comprador.identificacion), opt('direccionComprador', cut(d.comprador.direccion, 300)),
      el('totalSinImpuestos', t.totalSinImpuestos), el('totalDescuento', t.totalDescuento),
      el('totalConImpuestos', t.totalConImpuestos.map(totalImpuestoXml)),
      el('propina', '0.00'), el('importeTotal', t.importeTotal), el('moneda', 'DOLAR'),
      el('pagos', d.pagos.map((p) => el('pago', [el('formaPago', p.formaPago), el('total', p.total), opt('plazo', p.plazo), opt('unidadTiempo', p.unidadTiempo)]))),
    ]),
    el('detalles', t.detalles.map((x) => el('detalle', [
      el('codigoPrincipal', cut(x.codigoPrincipal, 25)), el('descripcion', cut(x.descripcion, 300)), el('cantidad', qty(x.cantidad)), el('precioUnitario', x.precioUnitario),
      el('descuento', x.descuento), el('precioTotalSinImpuesto', x.precioTotalSinImpuesto), el('impuestos', x.impuestos.map((i) => impuestoXml(i))),
    ]))),
    infoAdicional(d.infoAdicional),
  ], { id: 'comprobante', version: DOC_TYPES['01'].version });
}

/** Nota de crédito 1.1.0 (returns, discounts after the sale, cancellation of an authorized invoice). */
function notaCredito(d) {
  const t = d.totales, s = d.sustento;
  return el('notaCredito', [
    infoTributaria(d),
    el('infoNotaCredito', [
      ...commonHead(d), ...comprador(d), opt('contribuyenteEspecial', d.emisor.contribuyenteEspecial), opt('obligadoContabilidad', d.emisor.obligadoContabilidad),
      el('codDocModificado', s.codDoc), el('numDocModificado', s.numero), el('fechaEmisionDocSustento', s.fechaEmision),
      el('totalSinImpuestos', t.totalSinImpuestos), el('valorModificacion', t.importeTotal), el('moneda', 'DOLAR'),
      el('totalConImpuestos', t.totalConImpuestos.map((x) => el('totalImpuesto', [el('codigo', x.codigo), el('codigoPorcentaje', x.codigoPorcentaje), el('baseImponible', x.baseImponible), el('valor', x.valor)]))),
      el('motivo', cut(d.motivo, 300)),
    ]),
    el('detalles', t.detalles.map((x) => el('detalle', [
      el('codigoInterno', cut(x.codigoPrincipal, 25)), el('descripcion', cut(x.descripcion, 300)), el('cantidad', qty(x.cantidad)), el('precioUnitario', x.precioUnitario),
      el('descuento', x.descuento), el('precioTotalSinImpuesto', x.precioTotalSinImpuesto), el('impuestos', x.impuestos.map((i) => impuestoXml(i))),
    ]))),
    infoAdicional(d.infoAdicional),
  ], { id: 'comprobante', version: DOC_TYPES['04'].version });
}

/** Nota de débito 1.0.0 (charges after the sale: interest, re-delivery costs…). */
function notaDebito(d) {
  const t = d.totales, s = d.sustento;
  return el('notaDebito', [
    infoTributaria(d),
    el('infoNotaDebito', [
      ...commonHead(d), ...comprador(d), opt('contribuyenteEspecial', d.emisor.contribuyenteEspecial), opt('obligadoContabilidad', d.emisor.obligadoContabilidad),
      el('codDocModificado', s.codDoc), el('numDocModificado', s.numero), el('fechaEmisionDocSustento', s.fechaEmision),
      el('totalSinImpuestos', t.totalSinImpuestos), el('impuestos', t.totalConImpuestos.map((i) => impuestoXml(i))), el('valorTotal', t.importeTotal),
      el('pagos', d.pagos.map((p) => el('pago', [el('formaPago', p.formaPago), el('total', p.total), opt('plazo', p.plazo), opt('unidadTiempo', p.unidadTiempo)]))),
    ]),
    el('motivos', t.detalles.map((x) => el('motivo', [el('razon', cut(x.descripcion, 300)), el('valor', x.precioTotalSinImpuesto)]))),
    infoAdicional(d.infoAdicional),
  ], { id: 'comprobante', version: DOC_TYPES['05'].version });
}

/** Guía de remisión 1.1.0 (goods moved by the shop or its carrier). */
function guiaRemision(d) {
  const g = d.guia;
  return el('guiaRemision', [
    infoTributaria(d),
    el('infoGuiaRemision', [
      opt('dirEstablecimiento', cut(d.emisor.dirEstablecimiento, 300)), el('dirPartida', cut(g.dirPartida, 300)), el('razonSocialTransportista', cut(g.transportista.razonSocial, 300)),
      el('tipoIdentificacionTransportista', g.transportista.tipo), el('rucTransportista', g.transportista.identificacion), opt('obligadoContabilidad', d.emisor.obligadoContabilidad),
      opt('contribuyenteEspecial', d.emisor.contribuyenteEspecial), el('fechaIniTransporte', g.fechaIni), el('fechaFinTransporte', g.fechaFin), el('placa', cut(g.placa, 20)),
    ]),
    el('destinatarios', g.destinatarios.map((x) => el('destinatario', [
      el('identificacionDestinatario', x.identificacion), el('razonSocialDestinatario', cut(x.razonSocial, 300)), el('dirDestinatario', cut(x.direccion, 300)),
      el('motivoTraslado', cut(x.motivo, 300)), opt('ruta', cut(x.ruta, 300)), opt('codDocSustento', x.sustento?.codDoc), opt('numDocSustento', x.sustento?.numero),
      opt('numAutDocSustento', x.sustento?.autorizacion), opt('fechaEmisionDocSustento', x.sustento?.fechaEmision),
      el('detalles', x.detalles.map((l) => el('detalle', [opt('codigoInterno', cut(l.codigo, 25)), el('descripcion', cut(l.descripcion, 300)), el('cantidad', qty(l.cantidad))]))),
    ]))),
    infoAdicional(d.infoAdicional),
  ], { id: 'comprobante', version: DOC_TYPES['06'].version });
}

/** Comprobante de retención 2.0.0 (only if the shop is a withholding agent). */
function comprobanteRetencion(d) {
  const r = d.retencion;
  return el('comprobanteRetencion', [
    infoTributaria(d),
    el('infoCompRetencion', [
      ...commonHead(d), opt('contribuyenteEspecial', d.emisor.contribuyenteEspecial), opt('obligadoContabilidad', d.emisor.obligadoContabilidad),
      el('tipoIdentificacionSujetoRetenido', r.sujeto.tipo), opt('tipoSujetoRetenido', r.sujeto.tipoSujeto), el('parteRel', r.parteRel ? 'SI' : 'NO'),
      el('razonSocialSujetoRetenido', cut(r.sujeto.razonSocial, 300)), el('identificacionSujetoRetenido', r.sujeto.identificacion), el('periodoFiscal', r.periodoFiscal),
    ]),
    el('docsSustento', r.documentos.map((x) => el('docSustento', [
      el('codSustento', x.codSustento), el('codDocSustento', x.codDoc), el('numDocSustento', x.numero), el('fechaEmisionDocSustento', x.fechaEmision),
      opt('numAutDocSustento', x.autorizacion), el('pagoLocExt', '01'), el('totalSinImpuestos', x.totalSinImpuestos), el('importeTotal', x.importeTotal),
      el('impuestosDocSustento', x.impuestos.map((i) => el('impuestoDocSustento', [el('codImpuestoDocSustento', i.codigo), el('codigoPorcentaje', i.codigoPorcentaje), el('baseImponible', i.baseImponible), el('tarifa', i.tarifa), el('valorImpuesto', i.valor)]))),
      el('retenciones', x.retenciones.map((i) => el('retencion', [el('codigo', i.codigo), el('codigoRetencion', i.codigoRetencion), el('baseImponible', i.baseImponible), el('porcentajeRetener', i.porcentaje), el('valorRetenido', i.valor)]))),
      el('pagos', x.pagos.map((p) => el('pago', [el('formaPago', p.formaPago), el('total', p.total)]))),
    ]))),
    infoAdicional(d.infoAdicional),
  ], { id: 'comprobante', version: DOC_TYPES['07'].version });
}

const BUILDERS = { '01': factura, '04': notaCredito, '05': notaDebito, '06': guiaRemision, '07': comprobanteRetencion };

/** The unsigned document (canonical form, without XML declaration). */
export function buildXml(doc) {
  const b = BUILDERS[doc.codDoc];
  if (!b) throw new Error(`Tipo de comprobante no admitido: ${doc.codDoc}`);
  return b(doc);
}

export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';
