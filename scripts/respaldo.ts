// Respaldo cifrado y restauración verificada de la base PostgreSQL de Al Horno.
//   npm run respaldo:crear                              → backups/ahp-AAAAMMDD-HHMMSS.ahpbak
//   npm run respaldo:restaurar -- <archivo> <url_destino> [--simulacro]
// Cifrado: AES-256-GCM; la llave se deriva con scrypt de AHP_LLAVE_RESPALDO y una sal aleatoria por archivo.
// El archivo no sirve sin la llave, y cualquier alteración se detecta (etiqueta de autenticación GCM).
// La llave NO se guarda junto al respaldo ni en Git. Nunca restaura sobre la base de origen.
import "./cargar-entorno";
import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { exigirDestinoDesechable } from "./guardia-bd";

const MAGIA = Buffer.from("AHPBAK01");
const BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";

function llave(sal: Buffer) {
  const secreto = process.env.AHP_LLAVE_RESPALDO;
  if (!secreto || secreto.length < 32) throw new Error("Falta AHP_LLAVE_RESPALDO (mínimo 32 caracteres) en el entorno.");
  if (secreto === process.env.AHP_SECRETO_SESION) throw new Error("AHP_LLAVE_RESPALDO debe ser distinta de AHP_SECRETO_SESION (claves separadas).");
  return scryptSync(secreto, sal, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

function ejecutar(cmd: string, args: string[], entrada?: Buffer) {
  const r = spawnSync(path.join(BIN, cmd), args, { input: entrada, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`${cmd} falló: ${r.stderr.toString().slice(0, 500)}`);
  return r.stdout;
}

export function cifrar(datos: Buffer) {
  const sal = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llave(sal), iv, { authTagLength: 16 });
  const cuerpo = Buffer.concat([c.update(datos), c.final()]);
  return Buffer.concat([MAGIA, sal, iv, c.getAuthTag(), cuerpo]);
}

export function descifrar(archivo: Buffer) {
  if (!archivo.subarray(0, 8).equals(MAGIA)) throw new Error("No es un respaldo de Al Horno.");
  const sal = archivo.subarray(8, 24), iv = archivo.subarray(24, 36), tag = archivo.subarray(36, 52);
  const d = createDecipheriv("aes-256-gcm", llave(sal), iv, { authTagLength: 16 }); // etiqueta completa: no se aceptan etiquetas truncadas
  d.setAuthTag(tag);
  return Buffer.concat([d.update(archivo.subarray(52)), d.final()]); // lanza si la llave es incorrecta o el archivo cambió
}

/** Huella de CONTENIDO por tabla: número de filas y MD5 de todas las filas ordenadas (no solo conteos). */
async function huellas(url: string) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    const tablas = (await c.query<{ t: string }>("select tablename t from pg_tables where schemaname='public' order by 1")).rows.map((r) => r.t);
    const out: Record<string, { filas: number; md5: string }> = {};
    for (const t of tablas) {
      const r = (await c.query(`select count(*)::int n, md5(coalesce(string_agg(x::text, E'\\n' order by x::text), '')) h from "${t}" x`)).rows[0];
      out[t] = { filas: r.n, md5: r.h };
    }
    return out;
  } finally { await c.end(); }
}

async function crear(url = process.env.DATABASE_URL_MIGRACION ?? process.env.DATABASE_URL!) {
  const sql = ejecutar("pg_dump", ["--no-owner", "--no-privileges", "--format=plain", "--dbname", url]);
  const cifrado = cifrar(sql);
  mkdirSync("backups", { recursive: true });
  const nombre = `backups/ahp-${new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)}.ahpbak`;
  writeFileSync(nombre, cifrado, { mode: 0o600 });
  const resumen = { archivo: nombre, bytes_sql: sql.length, bytes_cifrado: cifrado.length, sha256_cifrado: createHash("sha256").update(cifrado).digest("hex"), tablas: await huellas(url) };
  writeFileSync(nombre + ".json", JSON.stringify(resumen, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ ...resumen, tablas: Object.keys(resumen.tablas).length }));
  return resumen;
}

async function restaurar(archivo: string, destino: string, confirmar: string | null, simulacro: boolean) {
  const origen = new URL(process.env.DATABASE_URL_MIGRACION ?? process.env.DATABASE_URL!);
  const dest = new URL(destino);
  if (origen.host === dest.host && origen.pathname === dest.pathname) throw new Error("Destino igual a la base de origen: restauración bloqueada.");
  const sql = descifrar(readFileSync(archivo));
  // el destino pasa por la MISMA compuerta fail-closed que el reinicio (ambiente, host local, base marcada, confirmación)
  const c = new Client({ connectionString: destino }); await c.connect();
  try {
    await exigirDestinoDesechable(c, destino, confirmar);
    await c.query("drop schema public cascade; create schema public;");
  } finally { await c.end(); }
  ejecutar("psql", ["--quiet", "--set", "ON_ERROR_STOP=1", "--dbname", destino], sql);
  const despues = await huellas(destino);
  let esperado: Record<string, { filas: number; md5: string }> | null = null;
  try { esperado = JSON.parse(readFileSync(archivo + ".json", "utf8")).tablas; } catch { /* sin manifiesto */ }
  if (!esperado) throw new Error("Falta el manifiesto del respaldo: no se puede verificar el contenido restaurado.");
  const faltan = Object.keys(esperado).filter((t) => !despues[t]);
  const distintas = Object.keys(esperado).filter((t) => despues[t] && (esperado![t].filas !== despues[t].filas || esperado![t].md5 !== despues[t].md5));
  const resumen = { restaurado_en: dest.pathname.slice(1), tablas: Object.keys(despues).length, filas: Object.values(despues).reduce((a, b) => a + b.filas, 0),
    tablas_con_contenido_identico: Object.keys(esperado).length - faltan.length - distintas.length, faltan, distintas, simulacro };
  console.log(JSON.stringify(resumen));
  if (faltan.length || distintas.length) throw new Error(`Contenido distinto tras restaurar: ${[...faltan, ...distintas].join(", ")}`);
  return resumen;
}

const [accion, a1, a2] = process.argv.slice(2);
(async () => {
  if (accion === "crear") await crear();
  else if (accion === "restaurar") {
    if (!a1 || !a2) throw new Error("Uso: restaurar <archivo> <url_destino> --confirmar=<base_destino>");
    await restaurar(a1, a2, process.argv.find((x) => x.startsWith("--confirmar="))?.slice(12) ?? null, false);
  }
  else if (accion === "simulacro") {
    // simulacro completo: respaldar, comprobar que el archivo alterado o con otra llave no abre, restaurar en una base aparte y comparar
    const r = await crear();
    const bytes = readFileSync(r.archivo);
    const alterado = Buffer.from(bytes); alterado[alterado.length - 10] ^= 0xff;
    let detectado = false; try { descifrar(alterado); } catch { detectado = true; }
    const llaveReal = process.env.AHP_LLAVE_RESPALDO; process.env.AHP_LLAVE_RESPALDO = "llave-incorrecta-de-prueba-0000000";
    let rechazada = false; try { descifrar(bytes); } catch { rechazada = true; }
    process.env.AHP_LLAVE_RESPALDO = llaveReal;
    if (!detectado || !rechazada) throw new Error("El cifrado no detectó alteración o llave incorrecta.");
    const destino = new URL(process.env.DATABASE_URL_MIGRACION!); destino.pathname = "/al_horno_restauracion";
    await restaurar(r.archivo, destino.toString(), "al_horno_restauracion", true);
    // ensayo de configuración errónea: restaurar sobre una base no desechable o sin confirmación debe bloquearse
    const malDestino = new URL(process.env.DATABASE_URL_MIGRACION!); malDestino.pathname = "/al_horno";
    let bloqueoSinMarca = false; try { await restaurar(r.archivo, malDestino.toString(), "al_horno", true); } catch (e) { bloqueoSinMarca = /BLOQUEADA/.test(String((e as Error).message)); }
    let bloqueoSinConfirmar = false; try { await restaurar(r.archivo, destino.toString(), null, true); } catch (e) { bloqueoSinConfirmar = /confirmación/.test(String((e as Error).message)); }
    if (!bloqueoSinMarca || !bloqueoSinConfirmar) throw new Error("La compuerta de restauración no bloqueó un destino indebido.");
    console.log(JSON.stringify({ simulacro: "correcto", alteracion_detectada: detectado, llave_incorrecta_rechazada: rechazada, destino_indebido_bloqueado: bloqueoSinMarca, sin_confirmacion_bloqueado: bloqueoSinConfirmar, texto_plano_en_archivo: bytes.includes(Buffer.from("CREATE TABLE")) }));
  } else throw new Error("Uso: crear | restaurar <archivo> <url_destino> | simulacro");
})().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
