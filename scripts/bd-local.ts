// Prepara PostgreSQL LOCAL para desarrollo y pruebas (nunca un servidor remoto):
//  - rol de migración (dueño del esquema) y rol de aplicación SIN permiso de crear bases ni cambiar estructura;
//  - bases dedicadas al_horno_dev, al_horno_test, al_horno_e2e, al_horno_demo y al_horno_restauracion;
//  - marca «ahp:desechable» en cada una (requisito de guardia-bd.ts para cualquier borrado).
//   AHP_PG_ADMIN_URL=postgres://postgres:...@127.0.0.1:5433/postgres npm run db:local
// Las contraseñas de los roles se toman de las URL de .env.local; no se imprimen.
import "./cargar-entorno";
import { Client } from "pg";
import { BASES_DESECHABLES, MARCA_DESECHABLE } from "./guardia-bd";
import { ambiente } from "../src/lib/ambiente";

const id = (s: string) => { if (!/^[a-z_][a-z0-9_]{0,40}$/.test(s)) throw new Error(`Identificador no válido: ${s}`); return s; };
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

(async () => {
  if (ambiente() === "produccion") throw new Error("Solo en ambiente local/test/e2e/demo.");
  const admin = process.env.AHP_PG_ADMIN_URL;
  const app = process.env.DATABASE_URL, mig = process.env.DATABASE_URL_MIGRACION;
  if (!admin || !app || !mig) throw new Error("Faltan AHP_PG_ADMIN_URL, DATABASE_URL o DATABASE_URL_MIGRACION.");
  for (const u of [admin, app, mig]) if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(new URL(u).hostname)) throw new Error("Solo servidores locales.");
  const ua = new URL(app), um = new URL(mig);
  const c = new Client({ connectionString: admin });
  await c.connect();
  try {
    for (const [u, extra] of [[um, "nocreatedb nocreaterole"], [ua, "nocreatedb nocreaterole"]] as const) {
      const rol = id(decodeURIComponent(u.username)), clave = decodeURIComponent(u.password);
      const existe = (await c.query("select 1 from pg_roles where rolname=$1", [rol])).rowCount;
      await c.query(`${existe ? "alter" : "create"} role ${rol} login ${extra} password ${lit(clave)}`);
    }
    const dueno = id(decodeURIComponent(um.username)), rolApp = id(decodeURIComponent(ua.username));
    for (const b of ["al_horno_dev", "al_horno_test", "al_horno_e2e", "al_horno_demo", "al_horno_restauracion"]) {
      if (!BASES_DESECHABLES.test(b)) throw new Error(b);
      if (!(await c.query("select 1 from pg_database where datname=$1", [b])).rowCount) await c.query(`create database ${b} owner ${dueno}`);
      else await c.query(`alter database ${b} owner to ${dueno}`);
      await c.query(`comment on database ${b} is ${lit(MARCA_DESECHABLE)}`);
      await c.query(`revoke all on database ${b} from public`);
      await c.query(`grant connect, temporary on database ${b} to ${rolApp}`);
      // el esquema public lo administra el rol de migración
      const cb = new Client({ connectionString: Object.assign(new URL(admin), { pathname: `/${b}` }).toString() });
      await cb.connect();
      await cb.query(`alter schema public owner to ${dueno}`);
      await cb.query("revoke create on schema public from public");
      await cb.end();
      console.log(`✓ ${b} (dueño ${dueno}, app ${rolApp}, marcada como desechable)`);
    }
  } finally { await c.end(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
