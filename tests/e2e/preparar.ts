// Preparación global de las pruebas de navegador (AHP-003 §2): base DESECHABLE propia al_horno_e2e,
// reiniciada desde cero con semilla ficticia. Nunca la base de desarrollo, ni staging, ni operación.
import "../../scripts/cargar-entorno";
import { migrar } from "../../scripts/migrar";

export default async function preparar() {
  const mig = process.env.E2E_DATABASE_URL_MIGRACION, app = process.env.E2E_DATABASE_URL;
  if (!mig || !app) throw new Error("Faltan E2E_DATABASE_URL y E2E_DATABASE_URL_MIGRACION (ver .env.example).");
  for (const u of [mig, app]) if (new URL(u).pathname !== "/al_horno_e2e") throw new Error("Las pruebas de navegador solo corren contra al_horno_e2e.");
  const prev = { ...process.env };
  Object.assign(process.env, { AHP_AMBIENTE: "e2e", DATABASE_URL: app, DATABASE_URL_MIGRACION: mig });
  try {
    await migrar(mig, { reset: true, confirmar: "al_horno_e2e", silencioso: true });
    const { sembrar } = await import("../../scripts/semilla");
    const { cerrarPool } = await import("../../src/server/db");
    await sembrar();
    await cerrarPool();
  } finally { process.env = prev; }
}
