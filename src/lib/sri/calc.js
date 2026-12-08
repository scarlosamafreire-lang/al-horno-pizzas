// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (src/einvoice/calc.js) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// Tax calculations of an electronic document, in integer cents (no binary floating point in any total).
//
// Conventions (documented in docs/facturacion/manual-configuracion-tributaria.md):
//   * The shop's prices INCLUDE IVA when the configuration says so (priceIncludesIva); the net amounts are derived.
//   * Per IVA rate code, the taxable base of the group is chosen so that base + IVA(base) equals exactly what the
//     customer paid for that group whenever such a base exists. When no base in cents reaches that amount (the rate
//     makes jumps of more than one cent), the closest one is used and the difference is reported as `roundingDiff`,
//     never hidden: the reconciliation shows it.
//   * The group base is shared among its lines by the largest remainder, so the lines add up to the group exactly.
//   * IVA of a group = round(base × rate); IVA of a line = round(line base × rate); half away from zero.
//   * Unit prices without IVA carry up to 6 decimals (factura 1.1.0), amounts 2.
import { IVA_RATES } from './codes.js';

export const toCents = (x) => { const n = Number(x); if (!Number.isFinite(n)) throw new Error(`Monto no válido: ${x}`); return Math.round(n * 100 + (n >= 0 ? 1e-9 : -1e-9)); };
export const money = (cents) => (cents / 100).toFixed(2);
export const dec6 = (x) => (Math.round(Number(x) * 1e6) / 1e6).toFixed(6);
/** Rounds cents × percent / 100, half away from zero. */
export const pctOf = (cents, pct) => { const v = (cents * pct) / 100; return Math.sign(v) * Math.round(Math.abs(v) + 1e-9); };

/** The base (cents) whose base + IVA equals `gross`, or the closest one. */
export function baseFromGross(gross, pct) {
  if (!pct) return { base: gross, diff: 0 };
  const guess = Math.round(gross / (1 + pct / 100));
  let best = null;
  for (let b = guess - 3; b <= guess + 3; b++) {
    const d = gross - (b + pctOf(b, pct));
    if (!best || Math.abs(d) < Math.abs(best.diff) || (Math.abs(d) === Math.abs(best.diff) && d > 0 && best.diff < 0)) best = { base: b, diff: d };
    if (d === 0) return { base: b, diff: 0 };
  }
  return best;
}

/** Shares `total` cents among `weights` by the largest remainder; the parts always add up to `total`. */
export function share(total, weights) {
  const sum = weights.reduce((t, w) => t + w, 0);
  if (!sum) return weights.map((_, i) => (i === 0 ? total : 0));
  const raw = weights.map((w) => (total * w) / sum), floor = raw.map(Math.floor);
  let rest = total - floor.reduce((t, x) => t + x, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (rest <= 0) break; floor[i] += 1; rest -= 1; }
  return floor;
}

/**
 * @param {{ code: string, description: string, quantity: number, unit: number, gross?: number, discount?: number,
 *   ivaCode: string|number }[]} lines  `unit` and `discount` in dollars as charged (with IVA when priceIncludesIva)
 * @param {{ priceIncludesIva: boolean }} opts
 */
export function computeDocument(lines, { priceIncludesIva }) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('El documento no tiene líneas.');
  const rows = lines.map((l, i) => {
    const rate = IVA_RATES[String(l.ivaCode)];
    if (!rate) throw new Error(`Línea ${i + 1}: código de IVA ${l.ivaCode} desconocido.`);
    if (!Number.isFinite(Number(l.quantity)) || Number(l.quantity) <= 0) throw new Error(`Línea ${i + 1}: cantidad no válida.`);
    const listCents = l.gross != null ? toCents(l.gross) : toCents(Number(l.unit) * Number(l.quantity));
    const discCents = toCents(l.discount ?? 0);
    if (discCents < 0 || discCents > listCents) throw new Error(`Línea ${i + 1}: descuento no válido.`);
    return { ...l, ivaCode: String(l.ivaCode), pct: rate.rate, listCents, paidCents: listCents - discCents };
  });

  // one group per IVA code: base chosen so that base + IVA = what was paid for the group
  const groups = new Map();
  for (const r of rows) { const g = groups.get(r.ivaCode) ?? { ivaCode: r.ivaCode, pct: r.pct, paid: 0, rows: [] }; g.paid += r.paidCents; g.rows.push(r); groups.set(r.ivaCode, g); }
  let roundingDiff = 0;
  for (const g of groups.values()) {
    if (priceIncludesIva) { const b = baseFromGross(g.paid, g.pct); g.base = b.base; roundingDiff += b.diff; } else g.base = g.paid;
    g.iva = pctOf(g.base, g.pct);
    const bases = share(g.base, g.rows.map((r) => r.paidCents));
    g.rows.forEach((r, i) => { r.baseCents = bases[i]; });
  }

  const detalles = rows.map((r) => {
    // amount before the discount, without IVA: the line's list amount scaled by the same factor as its paid amount
    const listNet = priceIncludesIva ? (r.paidCents ? Math.max(r.baseCents, Math.round((r.listCents * r.baseCents) / r.paidCents)) : baseFromGross(r.listCents, r.pct).base) : r.listCents;
    const descuento = listNet - r.baseCents;
    return {
      codigoPrincipal: r.code, descripcion: r.description, cantidad: Number(r.quantity),
      precioUnitario: dec6(listNet / 100 / Number(r.quantity)), descuento: money(descuento), precioTotalSinImpuesto: money(r.baseCents),
      impuestos: [{ codigo: '2', codigoPorcentaje: r.ivaCode, tarifa: String(r.pct), baseImponible: money(r.baseCents), valor: money(pctOf(r.baseCents, r.pct)) }],
      _cents: { base: r.baseCents, descuento, listNet },
    };
  });
  const totalSinImpuestos = [...groups.values()].reduce((t, g) => t + g.base, 0);
  const totalIva = [...groups.values()].reduce((t, g) => t + g.iva, 0);
  const totalDescuento = detalles.reduce((t, d) => t + d._cents.descuento, 0);
  const paid = rows.reduce((t, r) => t + r.paidCents, 0);
  const importe = totalSinImpuestos + totalIva;
  return {
    detalles,
    totalSinImpuestos: money(totalSinImpuestos), totalDescuento: money(totalDescuento),
    totalConImpuestos: [...groups.values()].sort((a, b) => Number(a.ivaCode) - Number(b.ivaCode)).map((g) => ({ codigo: '2', codigoPorcentaje: g.ivaCode, baseImponible: money(g.base), tarifa: String(g.pct), valor: money(g.iva) })),
    importeTotal: money(importe),
    // what the customer paid (with IVA when the prices include it) minus the document's total: 0 in almost every case
    roundingDiff: money(priceIncludesIva ? paid - importe : 0),
    cents: { totalSinImpuestos, totalIva, totalDescuento, importe, paid },
  };
}
