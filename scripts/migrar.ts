// Aplica las migraciones SQL de db/migraciones en orden, una transacción por archivo.
// Registra el hash de cada archivo: si una migración aplicada cambia, se detiene (las migraciones no se reescriben).
// La migración es NO destructiva. --reset (DROP SCHEMA) pasa antes por la compuerta fail-closed de guardia-bd.ts:
// ambiente desechable, host local, base dedicada marcada y confirmación explícita con el nombre de la base.
// Se conecta con el rol de MIGRACIÓN (DATABASE_URL_MIGRACION, dueño del esquema); al terminar concede a la
// aplicación (rol AHP_ROL_APP, por defecto ahp_app) solo lectura/escritura de datos, sin DDL, y quita UPDATE/DELETE
// sobre las tablas de solo anexado (bitácora, kardex, eventos).
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { Client } from "pg";
import "./cargar-entorno";
import { exigirDestinoDesechable } from "./guardia-bd";

const SOLO_ANEXAR = ["bitacora", "kardex", "pedido_eventos", "intentos_ingreso", "pedido_versiones", "devoluciones", "devolucion_items", "reembolsos", "importaciones"];

export async function migrar(url: string, { reset = false, silencioso = false, confirmar = null as string | null, rolApp = process.env.AHP_ROL_APP ?? "ahp_app" } = {}) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    if (reset) {
      await exigirDestinoDesechable(c, url, confirmar);
      await c.query("drop schema public cascade; create schema public;");
    }
    await c.query("create table if not exists schema_migraciones (nombre text primary key, sha256 text not null, aplicada_en timestamptz not null default now())");
    const dir = path.resolve(process.cwd(), "db/migraciones");
    const archivos = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const hechas = new Map((await c.query("select nombre, sha256 from schema_migraciones")).rows.map((r) => [r.nombre, r.sha256]));
    for (const f of archivos) {
      const sql = readFileSync(path.join(dir, f), "utf8");
      const h = createHash("sha256").update(sql).digest("hex");
      if (hechas.has(f)) {
        if (hechas.get(f) !== h) throw new Error(`La migración ${f} cambió después de aplicarse. Crea una migración nueva.`);
        continue;
      }
      await c.query("begin");
      try {
        await c.query(sql);
        await c.query("insert into schema_migraciones(nombre, sha256) values ($1,$2)", [f, h]);
        await c.query("commit");
        if (!silencioso) console.log(`✓ ${f}`);
      } catch (e) { await c.query("rollback"); throw e; }
    }
    await concederPermisosApp(c, rolApp);
  } finally { await c.end(); }
}

/** Mínimo privilegio: la app lee y escribe datos, no cambia estructura; las tablas de solo anexado no admiten UPDATE/DELETE. */
async function concederPermisosApp(c: Client, rol: string) {
  if (!/^[a-z_][a-z0-9_]{0,40}$/.test(rol)) throw new Error("AHP_ROL_APP no válido.");
  const yo = (await c.query("select current_user u")).rows[0].u as string;
  const existe = (await c.query("select 1 from pg_roles where rolname=$1", [rol])).rowCount;
  if (rol === yo || !existe) return; // instalación de un solo rol (no recomendada): se informa en el escaneo de seguridad
  await c.query(`grant usage on schema public to ${rol}`);
  await c.query(`grant select, insert, update, delete on all tables in schema public to ${rol}`);
  await c.query(`grant usage, select on all sequences in schema public to ${rol}`);
  await c.query(`revoke update, delete, truncate on ${SOLO_ANEXAR.join(", ")} from ${rol}`);
  await c.query(`revoke delete, truncate on schema_migraciones from ${rol}`);
  await c.query(`revoke insert, update on schema_migraciones from ${rol}`);
}

const argumento = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? null;

if (process.argv[1]?.endsWith("migrar.ts")) {
  const url = process.env.DATABASE_URL_MIGRACION;
  if (!url) { console.error("Falta DATABASE_URL_MIGRACION (rol de migración, distinto del rol de la aplicación)."); process.exit(1); }
  migrar(url, { reset: process.argv.includes("--reset"), confirmar: argumento("confirmar") }).then(() => console.log("Migraciones al día."), (e) => { console.error(e.message); process.exit(1); });
}
