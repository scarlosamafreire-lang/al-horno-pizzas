// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (src/tax-id.js) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// Buyer identification for the invoice (Ecuador). Checks the format and the check digit of a cédula or RUC, as the
// SRI's algorithms define them; it does not confirm that the number exists (that needs the SRI, which is manual).
//
// SRI: purchases over USD 50 must be invoiced with the buyer's details, not as "consumidor final"
// (SRI's official channels, read on 27/11/2026). Confirm the rule with the shop's accountant before going live.

export const CONSUMER_FINAL_LIMIT = 50;
export const CONSUMER_FINAL_ID = '9999999999999';
export const TAX_ID_TYPES = Object.freeze({ consumidor_final: 'Consumidor final', cedula: 'Cédula', ruc: 'RUC', pasaporte: 'Pasaporte' });

const digits = (s) => [...s].map(Number);

/** Cédula: 10 digits, province 01–24 (or 30 for Ecuadorians abroad), third digit below 6, module-10 check digit. */
export function isCedula(v) {
  if (!/^\d{10}$/.test(v)) return false;
  const d = digits(v), prov = Number(v.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30) || d[2] >= 6) return false;
  const sum = d.slice(0, 9).reduce((t, x, i) => { const y = i % 2 === 0 ? x * 2 : x; return t + (y > 9 ? y - 9 : y); }, 0);
  return (10 - (sum % 10)) % 10 === d[9];
}

const mod11 = (d, coefs, check) => { const r = coefs.reduce((t, c, i) => t + c * d[i], 0) % 11; return (r === 0 ? 0 : 11 - r) === check; };

/** RUC: 13 digits. Natural person (cédula + establishment), public entity (third digit 6) or private company (9). */
export function isRuc(v) {
  if (!/^\d{13}$/.test(v)) return false;
  const d = digits(v), prov = Number(v.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;
  if (d[2] < 6) return isCedula(v.slice(0, 10)) && v.slice(10) !== '000';
  if (d[2] === 6) return mod11(d, [3, 2, 7, 6, 5, 4, 3, 2], d[8]) && v.slice(9) !== '0000';
  if (d[2] === 9) return mod11(d, [4, 3, 2, 7, 6, 5, 4, 3, 2], d[9]) && v.slice(10) !== '000';
  return false;
}

/**
 * Cleans and checks the invoice data. Returns { billing } or { errors } keyed by form field.
 * @param {{ type?: string, id?: string, name?: string, email?: string } | undefined} input
 * @param {{ total: number, customerName: string, customerEmail: string }} ctx
 */
export function checkBilling(input, { total, customerName, customerEmail }) {
  const type = input?.type || 'consumidor_final';
  const errors = {};
  if (typeof type !== 'string' || !Object.hasOwn(TAX_ID_TYPES, type)) return { errors: { taxType: 'Elige cómo quieres tu factura.' } };
  if (type === 'consumidor_final') {
    if (total > CONSUMER_FINAL_LIMIT) return { errors: { taxType: `Para compras de más de $${CONSUMER_FINAL_LIMIT} el SRI exige la factura con tus datos: elige cédula, RUC o pasaporte.` } };
    return { billing: { type, id: CONSUMER_FINAL_ID, name: 'Consumidor final', email: customerEmail } };
  }
  const id = String(input?.id ?? '').replace(/[\s.-]/g, '').toUpperCase();
  if (type === 'cedula' && !isCedula(id)) errors.taxId = 'Revisa la cédula: son 10 dígitos y el último es de verificación.';
  if (type === 'ruc' && !isRuc(id)) errors.taxId = 'Revisa el RUC: son 13 dígitos y deben corresponder a una cédula o sociedad válida.';
  if (type === 'pasaporte' && !/^[A-Z0-9]{5,20}$/.test(id)) errors.taxId = 'Escribe el número de pasaporte (letras y números).';
  const name = String(input?.name ?? '').trim() || customerName;
  if (type === 'ruc' && !String(input?.name ?? '').trim()) errors.taxName = 'Escribe la razón social o el nombre que figura en el RUC.';
  const email = String(input?.email ?? '').trim().toLowerCase() || customerEmail;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.taxEmail = 'Escribe el correo donde llegará la factura.';
  // prepared for the electronic invoice (Directiva 014; NOT active): the buyer's address and phone, both optional
  const address = String(input?.address ?? '').trim(), phone = String(input?.phone ?? '').trim();
  if (address.length > 300) errors.taxAddress = 'La dirección fiscal admite hasta 300 caracteres.';
  if (phone && !/^[0-9+\s()-]{7,20}$/.test(phone)) errors.taxPhone = 'Revisa el teléfono de facturación.';
  if (Object.keys(errors).length) return { errors };
  return { billing: { type, id, name: name.slice(0, 120), email, ...(address ? { address } : {}), ...(phone ? { phone } : {}) } };
}
