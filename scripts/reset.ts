// Reinicio COMPLETO de una base desechable: borra el esquema, aplica migraciones y carga la semilla ficticia.
//   npm run db:reset -- --confirmar=al_horno_dev
// Pasa por la compuerta fail-closed de guardia-bd.ts (ambiente, host local, base marcada, confirmación).
import "./cargar-entorno";
import { migrar } from "./migrar";
import { sembrar } from "./semilla";
import { cerrarPool } from "../src/server/db";

const confirmar = process.argv.find((a) => a.startsWith("--confirmar="))?.slice(12) ?? null;
const url = process.env.DATABASE_URL_MIGRACION;
(async () => {
  if (!url) throw new Error("Falta DATABASE_URL_MIGRACION.");
  if (new URL(url).pathname !== new URL(process.env.DATABASE_URL ?? url).pathname) throw new Error("DATABASE_URL y DATABASE_URL_MIGRACION apuntan a bases distintas.");
  await migrar(url, { reset: true, confirmar });
  await sembrar();
  console.log("Base reiniciada con semilla ficticia.");
})().then(() => cerrarPool(), async (e) => { console.error(e.message); await cerrarPool(); process.exit(1); });
