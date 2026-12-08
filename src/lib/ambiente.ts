// Ambiente de ejecución (AHP-003 §2). Falla cerrado: si AHP_AMBIENTE falta o no es un valor conocido de
// desarrollo/pruebas, el sistema se comporta como PRODUCCIÓN (sin simuladores, sin accesos de demostración,
// sin operaciones destructivas sobre la base).
export type Ambiente = "local" | "test" | "e2e" | "demo" | "produccion";
const DESECHABLES = ["local", "test", "e2e", "demo"] as const;

type Entorno = Record<string, string | undefined>;

export function ambiente(env: Entorno = process.env): Ambiente {
  const a = env.AHP_AMBIENTE?.trim();
  if (env.NODE_ENV === "production" && a !== "demo" && a !== "e2e") return "produccion";
  return (DESECHABLES as readonly string[]).includes(a ?? "") ? (a as Ambiente) : "produccion";
}

/** Simuladores (WhatsApp, plataformas, impresoras, SRI de prueba) solo fuera de producción. */
export const simulacionPermitida = (env: Entorno = process.env) => ambiente(env) !== "produccion";

/** Accesos rápidos y contraseña de demostración en la pantalla de ingreso: solo en el equipo local del desarrollador
 * y solo si se piden expresamente. Nunca en la previsualización privada ni en producción. */
export const accesosDemoVisibles = (env: Entorno = process.env) =>
  (ambiente(env) === "local" || ambiente(env) === "e2e") && env.AHP_ACCESOS_DEMO === "si";
