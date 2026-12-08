// Compuerta FAIL-CLOSED para cualquier operación destructiva sobre PostgreSQL (DROP SCHEMA, restauración, limpieza).
// AHP-003 §2: antes de destruir nada se exige TODO lo siguiente; si falta una sola condición, se bloquea.
//   1. AHP_AMBIENTE inequívoco de desarrollo/pruebas (local, test, e2e, demo) y NODE_ENV distinto de production
//      salvo e2e/demo explícitos. Sin indicador → bloqueado.
//   2. Host de la URL en la propia máquina (127.0.0.1, ::1, localhost o socket Unix). Host remoto → bloqueado.
//   3. Nombre de base de la lista dedicada (al_horno_dev, _test, _e2e, _demo, _restauracion). «al_horno» a secas,
//      o cualquier otro nombre, → bloqueado.
//   4. Verificación del destino REAL consultando al servidor: current_database() coincide con la URL, el servidor
//      escucha en loopback y la base lleva la marca «ahp:desechable» (COMMENT ON DATABASE) que solo pone
//      scripts/bd-local.ts. Una base operativa nunca la tiene.
//   5. Confirmación explícita: el llamador repite el nombre exacto de la base (--confirmar=<nombre>).
import type { Client } from "pg";
import { ambiente } from "../src/lib/ambiente";

export const BASES_DESECHABLES = /^al_horno_(dev|test|e2e|demo|restauracion)$/;
export const MARCA_DESECHABLE = "ahp:desechable";
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost", "[::1]"]);

export type HechosDestino = {
  env: Record<string, string | undefined>;
  url: string;
  confirmar?: string | null;
  servidor?: { base: string; direccion: string | null; marca: string | null };
};

/** Devuelve la lista de motivos de bloqueo (vacía = permitido). Función pura: se prueba sin base de datos. */
export function motivosDeBloqueo(h: HechosDestino): string[] {
  const m: string[] = [];
  const amb = ambiente(h.env);
  if (amb === "produccion") m.push(`AHP_AMBIENTE no indica un ambiente desechable (valor: ${h.env.AHP_AMBIENTE ?? "ausente"}).`);
  if (h.env.AHP_PRODUCCION === "si") m.push("AHP_PRODUCCION=si: operación destructiva prohibida.");
  let u: URL | null = null;
  try { u = new URL(h.url); } catch { m.push("URL de base no válida."); }
  if (u) {
    const host = decodeURIComponent(u.hostname);
    const socket = u.searchParams.get("host");
    const local = host === "" ? Boolean(socket?.startsWith("/")) : LOOPBACK.has(host);
    if (!local) m.push(`Host no local: «${host || socket}».`);
    const base = decodeURIComponent(u.pathname.replace(/^\//, ""));
    if (!BASES_DESECHABLES.test(base)) m.push(`La base «${base}» no está en la lista de bases desechables.`);
    if (h.confirmar !== base) m.push(`Falta confirmación explícita: repite el nombre de la base (--confirmar=${base}).`);
    if (h.servidor) {
      if (h.servidor.base !== base) m.push(`El servidor reporta la base «${h.servidor.base}», distinta de la URL.`);
      if (h.servidor.direccion && !["127.0.0.1", "::1"].includes(h.servidor.direccion.replace(/\/\d+$/, ""))) m.push(`El servidor escucha en ${h.servidor.direccion}, no en loopback.`);
      if (h.servidor.marca !== MARCA_DESECHABLE) m.push(`La base no lleva la marca «${MARCA_DESECHABLE}» (scripts/bd-local.ts).`);
    } else m.push("No se pudo verificar el destino en el servidor.");
  }
  return m;
}

export async function hechosDelServidor(c: Client) {
  const r = await c.query<{ base: string; direccion: string | null; marca: string | null }>(
    `select current_database() as base, inet_server_addr()::text as direccion,
            shobj_description((select oid from pg_database where datname = current_database()), 'pg_database') as marca`);
  return r.rows[0];
}

/** Lanza si el destino no cumple TODAS las condiciones. Se llama con la conexión ya abierta y antes de cualquier DDL. */
export async function exigirDestinoDesechable(c: Client, url: string, confirmar: string | null | undefined, env = process.env) {
  let servidor: HechosDestino["servidor"];
  try { servidor = await hechosDelServidor(c); } catch { servidor = undefined; }
  const motivos = motivosDeBloqueo({ env, url, confirmar, servidor });
  if (motivos.length) {
    const e = new Error(`Operación destructiva BLOQUEADA:\n - ${motivos.join("\n - ")}`);
    (e as Error & { codigo: string }).codigo = "DESTINO_NO_DESECHABLE";
    throw e;
  }
}
