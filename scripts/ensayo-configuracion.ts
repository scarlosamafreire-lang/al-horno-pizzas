// Ensayo de reinicio ante configuración errónea (AHP-003 §8). Arranca la COMPILACIÓN DE PRODUCCIÓN local
// (AHP_DIST_DIR=.next-prod, ya construida) en el puerto 3300 con configuraciones equivocadas y comprueba que falla
// CERRADO, sin filtrar detalles internos; después la arranca bien y comprueba que se recupera. No toca bases reales.
//   AHP_DIST_DIR=.next-prod npx next build   (una vez)
//   npx tsx scripts/ensayo-configuracion.ts
import "./cargar-entorno";
import { spawn, type ChildProcess } from "node:child_process";

const PUERTO = 3300, BASE = `http://localhost:${PUERTO}`;
const H = { "x-ahp": "1", "content-type": "application/json", origin: BASE };
const bueno = process.env.DATABASE_URL!;
type Caso = { nombre: string; env: Record<string, string | undefined>; comprobar: () => Promise<string[]> };

async function arrancar(env: Record<string, string | undefined>) {
  const p = spawn("npx", ["next", "start", "-p", String(PUERTO)], { env: { ...process.env, AHP_DIST_DIR: ".next-prod", ...env } as NodeJS.ProcessEnv, stdio: "pipe", detached: true });
  let log = ""; p.stdout!.on("data", (d) => (log += d)); p.stderr!.on("data", (d) => (log += d));
  try { await fetch(`${BASE}/ingresar`); throw new Error(`el puerto ${PUERTO} ya está ocupado: el ensayo no sería válido`); } catch (e) { if ((e as Error).message.includes("ocupado")) throw e; }
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/ingresar`); return { p, log: () => log }; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("no arrancó: " + log.slice(-500));
}
// se detiene TODO el grupo de procesos (npx → next → next-server); si no, el servidor anterior sigue en el puerto
const parar = async (p: ChildProcess) => {
  try { process.kill(-p.pid!, "SIGTERM"); } catch { /* ya terminó */ }
  const salio = new Promise<void>((r) => { if (p.exitCode != null) r(); else p.once("exit", () => r()); });
  await Promise.race([salio, new Promise((r) => setTimeout(r, 10_000))]);
  try { process.kill(-p.pid!, "SIGKILL"); } catch { /* ya terminó */ }
  await new Promise((r) => setTimeout(r, 1000));
};
async function ingresar(cuenta: string) {
  const r = await fetch(`${BASE}/api/sesion`, { method: "POST", headers: H, body: JSON.stringify({ email: `${cuenta}@demo.alhorno.test`, clave: "PruebaLocal-2026" }) });
  return { r, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
}

const casos: Caso[] = [
  { nombre: "AHP_AMBIENTE ausente ⇒ se comporta como producción: sin simuladores ni accesos de demostración", env: { AHP_AMBIENTE: undefined, AHP_ACCESOS_DEMO: "si" }, comprobar: async () => {
    const f: string[] = [];
    const html = await (await fetch(`${BASE}/ingresar`)).text();
    if (/PruebaLocal|Accesos de demostración/i.test(html)) f.push("el ingreso muestra accesos de demostración");
    const { cookie } = await ingresar("caja");
    const s = await fetch(`${BASE}/api/canales`, { method: "POST", headers: { ...H, cookie }, body: JSON.stringify({ accion: "whatsapp_simular", telefono: "+593000000000", texto: "hola" }) });
    if (s.ok) f.push(`el simulador de WhatsApp respondió ${s.status}`);
    return f;
  } },
  { nombre: "AHP_AMBIENTE con valor desconocido («prod-test») ⇒ también producción", env: { AHP_AMBIENTE: "prod-test", AHP_ACCESOS_DEMO: "si" }, comprobar: async () => {
    const html = await (await fetch(`${BASE}/ingresar`)).text();
    return /PruebaLocal|Accesos de demostración/i.test(html) ? ["accesos de demostración visibles"] : [];
  } },
  { nombre: "Base de datos inaccesible (contraseña errónea) ⇒ error controlado, sin detalles internos", env: { DATABASE_URL: bueno.replace(/:\/\/([^:]+):[^@]*@/, "://$1:clave-equivocada@") }, comprobar: async () => {
    const f: string[] = [];
    const { r } = await ingresar("caja");
    const t = await r.text();
    if (r.ok) f.push("el ingreso funcionó sin base");
    if (/password|authentication|stack|at \w+ \(|postgres|5433/i.test(t)) f.push(`la respuesta filtra detalles: ${t.slice(0, 120)}`);
    return f;
  } },
  { nombre: "Webhooks reales sin activar ⇒ 423 y sin pedidos", env: {}, comprobar: async () => {
    const f: string[] = [];
    for (const w of ["whatsapp", "pedidosya", "ubereats"]) { const r = await fetch(`${BASE}/api/webhooks/${w}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); if (r.status !== 423) f.push(`${w} respondió ${r.status}`); }
    return f;
  } },
  { nombre: "Configuración corregida ⇒ el sistema vuelve a operar", env: { AHP_AMBIENTE: "local" }, comprobar: async () => {
    const { r, cookie } = await ingresar("caja");
    if (!r.ok) return [`ingreso ${r.status}`];
    const c = await fetch(`${BASE}/api/catalogo`, { headers: { ...H, cookie } });
    return c.ok ? [] : [`catálogo ${c.status}`];
  } },
];

(async () => {
  let fallas = 0;
  for (const c of casos) {
    const s = await arrancar(c.env);
    let f: string[];
    try { f = await c.comprobar(); } catch (e) { f = [`excepción: ${(e as Error).message}`, `registro: ${s.log().slice(-400)}`]; }
    await parar(s.p);
    fallas += f.length;
    console.log(JSON.stringify({ caso: c.nombre, resultado: f.length ? "FALLA" : "correcto", detalles: f }));
  }
  process.exit(fallas ? 1 : 0);
})();
