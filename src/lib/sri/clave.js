// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (src/einvoice/clave.js) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// Clave de acceso (49 digits) of the SRI's offline scheme:
//   fecha de emisión ddmmaaaa (8) · tipo de comprobante (2) · RUC (13) · ambiente (1) · serie estab+ptoEmi (6)
//   · secuencial (9) · código numérico (8) · tipo de emisión (1) · dígito verificador módulo 11 (1)
// Check digit: weights 2..7 from right to left over the first 48 digits; 11 − (sum mod 11); 11 → 0, 10 → 1.

export function mod11(digits48) {
  if (!/^\d+$/.test(digits48)) throw new Error('Solo dígitos.');
  let sum = 0, w = 2;
  for (let i = digits48.length - 1; i >= 0; i--) { sum += Number(digits48[i]) * w; w = w === 7 ? 2 : w + 1; }
  const d = 11 - (sum % 11);
  return d === 11 ? 0 : d === 10 ? 1 : d;
}

const pad = (v, n) => String(v).padStart(n, '0');

/**
 * @param {{ fecha: string, codDoc: string, ruc: string, ambiente: string|number, estab: string, ptoEmi: string,
 *   secuencial: string|number, codigoNumerico: string, tipoEmision?: string }} p  fecha as dd/mm/aaaa
 */
export function claveAcceso(p) {
  const [dd, mm, yyyy] = String(p.fecha).split('/');
  const parts = [dd + mm + yyyy, p.codDoc, p.ruc, String(p.ambiente), pad(p.estab, 3) + pad(p.ptoEmi, 3), pad(p.secuencial, 9), pad(p.codigoNumerico, 8), p.tipoEmision ?? '1'];
  const base = parts.join('');
  if (!/^\d{48}$/.test(base)) throw new Error('Los datos de la clave de acceso no forman 48 dígitos.');
  return base + mod11(base);
}

/** Splits and checks a clave de acceso; null when it is not well formed. */
export function parseClave(clave) {
  if (!/^\d{49}$/.test(String(clave ?? ''))) return null;
  if (mod11(clave.slice(0, 48)) !== Number(clave[48])) return null;
  return { fecha: `${clave.slice(0, 2)}/${clave.slice(2, 4)}/${clave.slice(4, 8)}`, codDoc: clave.slice(8, 10), ruc: clave.slice(10, 23), ambiente: clave[23],
    estab: clave.slice(24, 27), ptoEmi: clave.slice(27, 30), secuencial: clave.slice(30, 39), codigoNumerico: clave.slice(39, 47), tipoEmision: clave[47] };
}

/** An 8-digit numeric code from a cryptographic random source. */
export function codigoNumerico() {
  const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a);
  return pad(a[0] % 100_000_000, 8);
}
