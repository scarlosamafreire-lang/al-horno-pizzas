// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (server/sri-ws.mjs) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// Client of the SRI's offline web services (Ficha técnica v2.34 §7–§8; WSDLs read on 03/12/2026 from celcer.sri.gob.ec).
//
//   Recepción:    validarComprobante(xml base64)            → RECIBIDA | DEVUELTA (+ mensajes)
//   Autorización: autorizacionComprobante(claveAcceso)      → AUTORIZADO | NO AUTORIZADO | EN PROCESO (+ mensajes)
//
// The PRODUCTION environment is refused unless the server's configuration explicitly allows it
// (SRI_PRODUCCION_HABILITADA=si), which no environment of this stage has (Directiva 016 §11.4).
// Every call has a time limit; a timeout or a network error is reported as `error_comunicacion`, never as a rejection,
// because the SRI may have received the document: the caller then asks for the authorization BEFORE sending again.

export const ENDPOINTS = Object.freeze({
  1: { recepcion: 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline', autorizacion: 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline' },
  2: { recepcion: 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/RecepcionComprobantesOffline', autorizacion: 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline' },
});

/** Error codes of the ficha técnica (§11) the engine acts on. */
export const SRI_CODES = Object.freeze({
  43: 'Clave de acceso registrada', 45: 'Secuencial registrado', 70: 'Clave de acceso en procesamiento',
  35: 'Documento inválido', 39: 'Firma inválida', 52: 'Error en diferencias', 65: 'Fecha de emisión extemporánea', 60: 'Ambiente de pruebas (advertencia)',
});

const decode = (s) => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const tag = (xml, name) => { const m = new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`).exec(xml); return m ? m[1] : null; };
const all = (xml, name) => [...String(xml ?? '').matchAll(new RegExp(`<(?:\\w+:)?${name}>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'g'))].map((m) => m[1]);
export const parseMessages = (xml) => all(xml, 'mensaje').filter((m) => m.includes('identificador')).map((m) => ({
  identificador: decode(tag(m, 'identificador')), mensaje: decode(tag(m, 'mensaje')), informacionAdicional: decode(tag(m, 'informacionAdicional') ?? ''), tipo: decode(tag(m, 'tipo')),
}));

/** Parses the reception answer. */
export function parseRecepcion(body) {
  const estado = decode(tag(body, 'estado') ?? '').trim();
  const mensajes = parseMessages(tag(body, 'comprobantes') ?? '');
  if (estado === 'RECIBIDA') return { kind: 'recibida', mensajes };
  if (estado === 'DEVUELTA') {
    const ids = new Set(mensajes.map((m) => m.identificador));
    // 43 / 45 / 70: the SRI already has this clave or sequential → ask for its authorization, never re-send
    if (ids.has('43') || ids.has('70')) return { kind: 'ya_recibida', mensajes };
    if (ids.has('45')) return { kind: 'secuencial_registrado', mensajes };
    return { kind: 'devuelta', mensajes };
  }
  return { kind: 'respuesta_desconocida', mensajes, estado };
}

/** Parses the authorization answer (the most recent authorization entry wins). */
export function parseAutorizacion(body) {
  const n = Number(decode(tag(body, 'numeroComprobantes') ?? '0'));
  const auths = all(body, 'autorizacion').filter((a) => a.includes('<estado>'));
  if (!n || !auths.length) return { kind: 'sin_registro', mensajes: [] };
  const parsed = auths.map((a) => ({
    estado: decode(tag(a, 'estado')).trim(), numeroAutorizacion: decode(tag(a, 'numeroAutorizacion') ?? '') || null,
    fechaAutorizacion: decode(tag(a, 'fechaAutorizacion') ?? '') || null, ambiente: decode(tag(a, 'ambiente') ?? '') || null,
    comprobante: decode(tag(a, 'comprobante') ?? '') || null, mensajes: parseMessages(tag(a, 'mensajes') ?? ''),
  }));
  const ok = parsed.find((p) => p.estado === 'AUTORIZADO');
  if (ok) {
    // an authorization without its number, date or document is not accepted as one
    if (!ok.numeroAutorizacion || !ok.fechaAutorizacion || !ok.comprobante) return { kind: 'respuesta_incompleta', mensajes: ok.mensajes };
    return { kind: 'autorizado', ...ok };
  }
  const last = parsed[0];
  // the ficha's example of a refusal says RECHAZADO (v2.34 p. 19); implementers report NO AUTORIZADO: both are a refusal
  if (last.estado === 'NO AUTORIZADO' || last.estado === 'RECHAZADO') return { kind: 'no_autorizado', ...last };
  if (last.estado === 'EN PROCESO' || last.estado === 'PPR') return { kind: 'en_proceso', ...last };
  return { kind: 'respuesta_desconocida', ...last };
}

const envelope = (ns, body) => `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ec="${ns}"><soapenv:Header/><soapenv:Body>${body}</soapenv:Body></soapenv:Envelope>`;
const toB64 = (s) => { const b = new TextEncoder().encode(s); let out = ''; for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(out); };

/**
 * @param {{ ambiente: '1'|'2'|1|2, allowProduction?: boolean, fetch?: typeof fetch, timeoutMs?: number, endpoints?: object }} opts
 */
export function createSriClient({ ambiente, allowProduction = false, fetch: f = globalThis.fetch, timeoutMs = 20_000, endpoints = ENDPOINTS } = {}) {
  const amb = String(ambiente);
  if (amb === '2' && !allowProduction) throw new Error('El ambiente de producción del SRI está desactivado en este entorno.');
  const ep = endpoints[amb];
  if (!ep) throw new Error(`Ambiente desconocido: ${ambiente}`);
  async function call(url, xml) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await f(url, { method: 'POST', headers: { 'content-type': 'text/xml; charset=utf-8', soapaction: '' }, body: xml, signal: ctrl.signal });
      const text = await res.text();
      // a SOAP fault or an HTTP error says nothing about whether the document arrived
      if (!res.ok && !/<(?:\w+:)?estado>/.test(text)) return { error: `HTTP ${res.status}` };
      return { text };
    } catch (e) {
      return { error: e?.name === 'AbortError' ? `Sin respuesta en ${timeoutMs / 1000} s` : 'Sin conexión con el SRI' };
    } finally { clearTimeout(timer); }
  }
  return {
    ambiente: amb, endpoints: ep,
    async enviar(signedXml) {
      const r = await call(ep.recepcion, envelope('http://ec.gob.sri.ws.recepcion', `<ec:validarComprobante><xml>${toB64(signedXml)}</xml></ec:validarComprobante>`));
      return r.error ? { kind: 'error_comunicacion', detalle: r.error, mensajes: [] } : parseRecepcion(r.text);
    },
    async autorizacion(claveAcceso) {
      if (!/^\d{49}$/.test(String(claveAcceso))) return { kind: 'clave_invalida', mensajes: [] };
      const r = await call(ep.autorizacion, envelope('http://ec.gob.sri.ws.autorizacion', `<ec:autorizacionComprobante><claveAccesoComprobante>${claveAcceso}</claveAccesoComprobante></ec:autorizacionComprobante>`));
      return r.error ? { kind: 'error_comunicacion', detalle: r.error, mensajes: [] } : parseAutorizacion(r.text);
    },
  };
}
