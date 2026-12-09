// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (src/einvoice/ride.js) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas; AHP-004 exporta Page y writePdf para reportes. Ver docs/auditoria-reutilizacion.md.
// RIDE (Representación Impresa del Documento Electrónico) as a PDF, written by hand: one A4 page per 30 lines,
// standard Helvetica fonts (no embedded files), Code 128 barcode of the clave de acceso. Contents follow the ficha
// técnica's RIDE section (emisor, comprador, detalle, impuestos, clave de acceso, autorización).
//
// A document that is not AUTHORIZED, or that was signed with a test certificate or in the test environment, carries
// the band "SIN VALIDEZ TRIBUTARIA" on every page: it can never pass for a valid receipt.
import { DOC_TYPES, IVA_RATES, PAYMENT_FORMS, ENVIRONMENTS } from './codes.js';

// ---------- Code 128 (sets B and C) ----------
const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
/** Module widths (bar, space, bar…) of a digits-only string in Code 128: set C for pairs, set B for an odd last digit. */
export function code128Digits(digits) {
  if (!/^\d+$/.test(digits)) throw new Error('Solo dígitos.');
  const codes = [105]; // Start C
  const pairs = digits.length - (digits.length % 2);
  for (let i = 0; i < pairs; i += 2) codes.push(Number(digits.slice(i, i + 2)));
  if (pairs < digits.length) { codes.push(100); codes.push(digits.charCodeAt(digits.length - 1) - 32); } // Code B, digit
  const check = codes.reduce((t, c, i) => t + c * (i === 0 ? 1 : i), 0) % 103;
  codes.push(check, 106);
  return codes.map((c) => C128[c]).join('').split('').map(Number);
}

// ---------- PDF primitives ----------
const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '–': 150, '—': 151 };
const winAnsi = (s) => [...String(s ?? '')].map((ch) => { const c = ch.codePointAt(0); if (c < 128 || (c >= 160 && c <= 255)) return c; return WIN[ch] ?? 63; });
const pdfStr = (s) => `(${winAnsi(s).map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c < 32 || c > 126 ? `\\${c.toString(8).padStart(3, '0')}` : String.fromCharCode(c))).join('')})`;
const W = { ' ': 278, '.': 278, ',': 278, '-': 333, ':': 278, '/': 278, '(': 333, ')': 333, '%': 889, '$': 556, '#': 556 };
/** Approximate Helvetica width (points) of a text, to cut and right-align. */
const width = (s, size, bold) => [...String(s)].reduce((t, ch) => t + (W[ch] ?? (/[0-9]/.test(ch) ? 556 : /[A-Z]/.test(ch) ? (bold ? 722 : 667) : /[il]/.test(ch) ? 222 : 556)), 0) * size / 1000;
const fit = (s, size, max, bold) => { let t = String(s ?? ''); while (t && width(t, size, bold) > max) t = t.slice(0, -1); return t.length < String(s ?? '').length ? `${t.slice(0, -1)}…` : t; };

class Page {
  constructor() { this.ops = []; }
  text(x, y, s, { size = 8, bold = false, right = false, center = false, max } = {}) {
    const t = max ? fit(s, size, max, bold) : String(s ?? '');
    const tx = right ? x - width(t, size, bold) : center ? x - width(t, size, bold) / 2 : x;
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(2)} ${y.toFixed(2)} Td ${pdfStr(t)} Tj ET`);
  }
  rect(x, y, w, h, { fill = false, gray } = {}) { this.ops.push(`${gray != null ? `${gray} g ${gray} G ` : ''}${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill ? 'f' : 'S'}${gray != null ? ' 0 g 0 G' : ''}`); }
  line(x1, y1, x2, y2) { this.ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`); }
  barcode(x, y, h, modules, moduleW) { let cx = x; modules.forEach((m, i) => { if (i % 2 === 0) this.ops.push(`${cx.toFixed(3)} ${y.toFixed(2)} ${(m * moduleW).toFixed(3)} ${h} re f`); cx += m * moduleW; }); }
}

function writePdf(pages, meta) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null), pagesId = add(null), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = pages.map((p) => {
    const content = p.ops.join('\n');
    const c = add(`<< /Length ${new TextEncoder().encode(content).length} >>\nstream\n${content}\nendstream`);
    return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfStr(meta.title)} /Producer (Al Horno Pizzas - entorno de pruebas) >>`);
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  const bytesLen = (s) => winAnsi(s).length;
  objs.forEach((o, i) => { offsets.push(bytesLen(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = bytesLen(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(winAnsi(out));
}

/**
 * @param {object} doc   the document model the XML was built from (src/invoicing.js), with `totales`, `emisor`, `comprador`
 * @param {{ estado: string, numeroAutorizacion?: string, fechaAutorizacion?: string, simulado?: boolean }} auth
 * @returns {Uint8Array} the PDF bytes
 */
export function renderRide(doc, auth) {
  const valid = auth.estado === 'autorizado' && !auth.simulado && String(doc.ambiente) === '2';
  const type = DOC_TYPES[doc.codDoc];
  const lines = doc.totales?.detalles ?? doc.guia?.destinatarios?.flatMap((d) => d.detalles.map((l) => ({ codigoPrincipal: l.codigo, descripcion: l.descripcion, cantidad: l.cantidad }))) ?? [];
  const perPage = 30, pageCount = Math.max(1, Math.ceil(lines.length / perPage));
  const pages = [];
  const number = `${doc.estab}-${doc.ptoEmi}-${doc.secuencial}`;
  for (let pi = 0; pi < pageCount; pi++) {
    const p = new Page();
    if (!valid) {
      p.rect(30, 800, 535, 22, { fill: true, gray: 0.85 });
      const band = auth.estado === 'autorizado' ? 'SIN VALIDEZ TRIBUTARIA: AMBIENTE DE PRUEBAS O CERTIFICADO DE PRUEBA' : `SIN VALIDEZ TRIBUTARIA: DOCUMENTO ${String(auth.estado).toUpperCase().replace('_', ' ')}`;
      p.text(297.5, 807, band, { size: 9, bold: true, center: true });
    }
    // emisor (left) and document box (right)
    const e = doc.emisor;
    p.rect(30, 610, 260, 180);
    let y = 770;
    p.text(40, y, e.nombreComercial || e.razonSocial, { size: 12, bold: true, max: 240 }); y -= 16;
    p.text(40, y, e.razonSocial, { size: 8, max: 240 }); y -= 14;
    p.text(40, y, `Dir. matriz: ${e.dirMatriz}`, { max: 240 }); y -= 11;
    if (e.dirEstablecimiento) { p.text(40, y, `Dir. establecimiento: ${e.dirEstablecimiento}`, { max: 240 }); y -= 11; }
    if (e.contribuyenteEspecial) { p.text(40, y, `Contribuyente especial n.º ${e.contribuyenteEspecial}`, { max: 240 }); y -= 11; }
    p.text(40, y, `Obligado a llevar contabilidad: ${e.obligadoContabilidad ?? 'NO'}`, { max: 240 }); y -= 11;
    if (e.agenteRetencion) { p.text(40, y, `Agente de retención, resolución n.º ${e.agenteRetencion}`, { max: 240 }); y -= 11; }
    if (e.leyendaRimpe) { p.text(40, y, e.leyendaRimpe, { bold: true, max: 240 }); y -= 11; }

    p.rect(300, 610, 265, 180);
    y = 775;
    p.text(310, y, `R.U.C.: ${e.ruc}`, { size: 10, bold: true }); y -= 16;
    p.text(310, y, type.label.toUpperCase(), { size: 12, bold: true }); y -= 14;
    p.text(310, y, `No. ${number}`, { size: 10 }); y -= 14;
    p.text(310, y, 'NÚMERO DE AUTORIZACIÓN', { bold: true }); y -= 10;
    p.text(310, y, auth.numeroAutorizacion ?? '— (no autorizado)', { size: 7, max: 250 }); y -= 12;
    p.text(310, y, `Fecha y hora de autorización: ${auth.fechaAutorizacion ?? '—'}`, { max: 250 }); y -= 11;
    p.text(310, y, `Ambiente: ${ENVIRONMENTS[doc.ambiente] ?? doc.ambiente}    Emisión: Normal`); y -= 12;
    p.text(310, y, 'CLAVE DE ACCESO', { bold: true }); y -= 34;
    const mods = code128Digits(doc.claveAcceso);
    const total = mods.reduce((t, m) => t + m, 0);
    p.barcode(310, y, 28, mods, 245 / total);
    p.text(310, y - 10, doc.claveAcceso, { size: 6.5 });

    // buyer
    p.rect(30, 555, 535, 48);
    if (doc.comprador) {
      p.text(40, 590, `Razón social / Nombres: ${doc.comprador.razonSocial}`, { max: 330 });
      p.text(380, 590, `Identificación: ${doc.comprador.identificacion}`);
      p.text(40, 577, `Fecha de emisión: ${doc.fechaEmision}`);
      if (doc.comprador.direccion) p.text(200, 577, `Dirección: ${doc.comprador.direccion}`, { max: 360 });
    } else p.text(40, 590, `Fecha de emisión: ${doc.fechaEmision}`);
    if (doc.sustento) p.text(40, 564, `Comprobante que se modifica: Factura ${doc.sustento.numero} del ${doc.sustento.fechaEmision}${doc.motivo ? `. Motivo: ${doc.motivo}` : ''}`, { max: 515 });

    // detail
    const cols = [[35, 'Código'], [120, 'Cant.'], [160, 'Descripción'], [430, 'P. unitario'], [490, 'Descuento'], [560, 'Total']];
    let ty = 540;
    p.rect(30, ty - 4, 535, 14, { fill: true, gray: 0.9 });
    cols.forEach(([x, h], i) => p.text(i === 1 ? 150 : x, ty, h, { bold: true, right: i === 1 || i >= 3 }));
    ty -= 14;
    for (const l of lines.slice(pi * perPage, (pi + 1) * perPage)) {
      p.text(35, ty, l.codigoPrincipal ?? '', { max: 80 }); p.text(150, ty, String(l.cantidad), { right: true });
      p.text(160, ty, l.descripcion, { max: 210 });
      if (l.precioUnitario != null) { p.text(430, ty, String(l.precioUnitario).replace(/(\.\d\d\d*?)0+$/, '$1'), { right: true }); p.text(490, ty, l.descuento, { right: true }); p.text(560, ty, l.precioTotalSinImpuesto, { right: true }); }
      ty -= 12;
    }
    // totals and additional information on the last page
    if (pi === pageCount - 1 && doc.totales) {
      const t = doc.totales;
      let yy = Math.min(ty - 10, 180);
      const rows = [
        ...t.totalConImpuestos.map((g) => [`SUBTOTAL ${IVA_RATES[g.codigoPorcentaje]?.label ?? g.codigoPorcentaje}`, g.baseImponible]),
        ['SUBTOTAL SIN IMPUESTOS', t.totalSinImpuestos], ['TOTAL DESCUENTO', t.totalDescuento],
        ...t.totalConImpuestos.filter((g) => Number(g.valor) > 0).map((g) => [`IVA ${g.tarifa} %`, g.valor]),
        ['VALOR TOTAL', t.importeTotal],
      ];
      p.rect(345, yy - rows.length * 12 + 6, 220, rows.length * 12 + 6);
      for (const [k, v] of rows) { p.text(350, yy, k, { bold: k === 'VALOR TOTAL', max: 150 }); p.text(560, yy, v, { right: true, bold: k === 'VALOR TOTAL' }); yy -= 12; }
      let iy = Math.min(ty - 10, 180);
      p.text(35, iy, 'Información adicional', { bold: true }); iy -= 12;
      for (const f of doc.infoAdicional ?? []) { if (f?.value) { p.text(35, iy, `${f.name}: ${f.value}`, { max: 300 }); iy -= 11; } }
      if (doc.pagos?.length) { iy -= 4; p.text(35, iy, 'Forma de pago', { bold: true }); iy -= 11; for (const pg of doc.pagos) { p.text(35, iy, `${PAYMENT_FORMS[pg.formaPago] ?? pg.formaPago}: $${pg.total}`, { max: 300 }); iy -= 11; } }
    }
    p.text(565, 20, `Página ${pi + 1} de ${pageCount}`, { size: 7, right: true });
    pages.push(p);
  }
  return writePdf(pages, { title: `${type.label} ${number}` });
}

// AHP-004: primitivas exportadas (sin cambios de lógica) para los reportes en PDF del backoffice.
export { Page, writePdf, width as anchoTexto };
