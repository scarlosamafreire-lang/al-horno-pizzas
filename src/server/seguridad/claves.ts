// Contraseñas con scrypt (Node, sin dependencias nativas). Patrón reutilizado de Dinamyca ERP
// (src/modules/auth/clave.ts), revisado: parámetros N=2^15, r=8, p=1, sal de 16 bytes, comparación en tiempo constante.
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

const scrypt = (clave: string, sal: Buffer, largo: number, op: ScryptOptions) =>
  new Promise<Buffer>((ok, mal) => scryptCb(clave, sal, largo, op, (e, k) => (e ? mal(e) : ok(k))));

const N = 2 ** 15, R = 8, P = 1, LARGO = 64, MEMORIA = 64 * 1024 * 1024;

export async function hashearClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const h = await scrypt(clave.normalize("NFKC"), sal, LARGO, { N, r: R, p: P, maxmem: MEMORIA });
  return ["scrypt", N, R, P, sal.toString("base64url"), h.toString("base64url")].join("$");
}

export async function verificarClave(clave: string, guardado: string | null | undefined): Promise<boolean> {
  if (!guardado) return false;
  const [alg, n, r, p, sal, hash] = guardado.split("$");
  if (alg !== "scrypt" || !sal || !hash) return false;
  const esperado = Buffer.from(hash, "base64url");
  if (!esperado.length) return false;
  const h = await scrypt(clave.normalize("NFKC"), Buffer.from(sal, "base64url"), esperado.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: MEMORIA });
  return h.length === esperado.length && timingSafeEqual(h, esperado);
}

/** Reglas mínimas: 12+ caracteres, letras y números. */
export function problemaDeClave(clave: string): string | null {
  if (clave.length < 12) return "La contraseña debe tener al menos 12 caracteres.";
  if (clave.length > 200) return "La contraseña es demasiado larga.";
  if (!/[a-zA-Z]/.test(clave) || !/\d/.test(clave)) return "La contraseña debe combinar letras y números.";
  return null;
}
