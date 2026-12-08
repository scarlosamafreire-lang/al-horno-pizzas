// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (src/einvoice/codes.js) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// Tables of the SRI's offline electronic-document scheme (Ficha técnica de comprobantes electrónicos, esquema offline;
// see docs/facturacion/fuentes-oficiales.md for the version and the sections each table comes from).
//
// None of these values decides the shop's tax treatment: which IVA rate applies to a product, the regime and the
// payment forms are chosen by Presidencia in the tax configuration (src/einvoice/config.js). The IVA rates are a
// CATALOG to choose from, never a fixed rate applied to every operation.

/** Document types (codDoc). */
export const DOC_TYPES = Object.freeze({
  '01': { label: 'Factura', root: 'factura', version: '1.1.0', prefix: 'FAC' },
  '04': { label: 'Nota de crédito', root: 'notaCredito', version: '1.1.0', prefix: 'NC' },
  '05': { label: 'Nota de débito', root: 'notaDebito', version: '1.0.0', prefix: 'ND' },
  '06': { label: 'Guía de remisión', root: 'guiaRemision', version: '1.1.0', prefix: 'GR' },
  '07': { label: 'Comprobante de retención', root: 'comprobanteRetencion', version: '2.0.0', prefix: 'RET' },
});

/** Buyer identification types (tipoIdentificacionComprador). */
export const BUYER_ID_TYPES = Object.freeze({ ruc: '04', cedula: '05', pasaporte: '06', consumidor_final: '07', exterior: '08' });
export const CONSUMIDOR_FINAL = Object.freeze({ id: '9999999999999', name: 'CONSUMIDOR FINAL' });

/** Environments (ambiente). Production stays disabled (Directiva 016 §11.4). */
export const ENVIRONMENTS = Object.freeze({ 1: 'Pruebas', 2: 'Producción' });

/** Tax codes (codigo) of the "impuestos" table. */
export const TAX_CODES = Object.freeze({ 2: 'IVA', 3: 'ICE', 5: 'IRBPNR' });

/**
 * IVA rate codes (codigoPorcentaje) of the ficha técnica. `rate` is the percentage written in <tarifa>. A rate is
 * marked `vigente: false` when the ficha keeps it only for documents of earlier periods: it can still be chosen for a
 * credit note on an old invoice, never for a new sale. The tax configuration chooses which of these apply.
 */
export const IVA_RATES = Object.freeze({
  0: { rate: 0, label: 'IVA 0 %', vigente: true },
  2: { rate: 12, label: 'IVA 12 % (hasta marzo de 2024)', vigente: false },
  3: { rate: 14, label: 'IVA 14 % (2016–2017)', vigente: false },
  4: { rate: 15, label: 'IVA 15 %', vigente: true },
  5: { rate: 5, label: 'IVA 5 %', vigente: true },
  6: { rate: 0, label: 'No objeto de impuesto', vigente: true },
  7: { rate: 0, label: 'Exento de IVA', vigente: true },
  8: { rate: 8, label: 'IVA diferenciado (8 %)', vigente: true },
  10: { rate: 13, label: 'IVA 13 %', vigente: true },
});

/** Payment forms (formaPago). */
export const PAYMENT_FORMS = Object.freeze({
  '01': 'Sin utilización del sistema financiero',
  15: 'Compensación de deudas',
  16: 'Tarjeta de débito',
  17: 'Dinero electrónico',
  18: 'Tarjeta prepago',
  19: 'Tarjeta de crédito',
  20: 'Otros con utilización del sistema financiero',
  21: 'Endoso de títulos',
});

/** Tax regimes the configuration supports. None is assigned by the system (Directiva 016 §11.1). */
export const REGIMES = Object.freeze({
  general: { label: 'Régimen general', legend: null, docs: ['01', '04', '05', '06', '07'] },
  rimpe_emprendedor: { label: 'RIMPE — Emprendedor', legend: 'CONTRIBUYENTE RÉGIMEN RIMPE', docs: ['01', '04', '05', '06', '07'] },
  rimpe_negocio_popular: { label: 'RIMPE — Negocio popular', legend: 'CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE', docs: ['01', '04', '05', '06', '07'] },
});

/** Withholding tax codes used by the retention document (codigo de impuesto a retener). */
export const RETENTION_TAXES = Object.freeze({ 1: 'Renta', 2: 'IVA', 6: 'ISD' });

/** Document states. Only `autorizado` is a valid tax document (and only in production with a real certificate). */
export const STATES = Object.freeze({
  borrador: 'Borrador (no firmado)',
  firmado: 'Firmado, sin enviar',
  enviado: 'Enviado, sin respuesta',
  recibido: 'Recibido por el SRI, esperando autorización',
  en_proceso: 'En procesamiento en el SRI',
  devuelto: 'Devuelto por el SRI (no recibido)',
  autorizado: 'Autorizado',
  no_autorizado: 'No autorizado',
  error_envio: 'Error de comunicación, se reintentará',
  reemplazado: 'Reemplazado por otro documento',
  descartado: 'Borrador descartado',
});
/** States that can never be shown or counted as an authorized document. */
export const NOT_VALID = new Set(Object.keys(STATES).filter((s) => s !== 'autorizado'));
/** States from which the document may still become authorized without a new sequential. */
export const IN_FLIGHT = new Set(['firmado', 'enviado', 'recibido', 'en_proceso', 'error_envio']);
