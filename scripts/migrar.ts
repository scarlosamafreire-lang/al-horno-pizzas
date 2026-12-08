// Aplica las migraciones SQL de db/migraciones en orden, una transacción por archivo.
// Registra el hash de cada archivo: si una migración aplicada cambia, se detiene (las migraciones no se reescriben).
// --reset borra el esquema público (solo permitido en bases cuyo nombre termina en _test o es al_horno local).
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { Client } from "pg";
import "./cargar-entorno";

export async function migrar(url: string, { reset = false, silencioso = false } = {}) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    if (reset) {
      const db = (await c.query("select current_database() as d")).rows[0].d as string;
      if (!/^al_horno(_[a-z0-9_]+)?$/.test(db)) throw new Error(`Reset rechazado en la base "${db}".`);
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
  } finally { await c.end(); }
}

if (process.argv[1]?.endsWith("migrar.ts")) {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error("Falta DATABASE_URL"); process.exit(1); }
  migrar(url, { reset: process.argv.includes("--reset") }).then(() => console.log("Migraciones al día."), (e) => { console.error(e.message); process.exit(1); });
}
