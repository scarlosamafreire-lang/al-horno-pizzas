// Escaneo de seguridad local (sin servicios externos):
//  1. Dependencias: npm audit (critical/high deben ser 0).
//  2. Secretos en archivos versionados por Git: llaves privadas, tokens con formato conocido, contraseñas en URLs,
//     variables sensibles con valor, archivos .env/.p12/.pem versionados.
//  3. Historial de Git: archivos sensibles alguna vez versionados.
//  4. Rutas de API: toda ruta usa el envoltorio `ruta()` (sesión + permiso + CSRF) salvo las públicas declaradas.
// Sale con código 1 si hay hallazgos críticos o altos.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

type Hallazgo = { severidad: "critica" | "alta" | "media"; tipo: string; detalle: string };
const hallazgos: Hallazgo[] = [];
const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 28 });

// 1. dependencias
let audit: { metadata?: { vulnerabilities?: Record<string, number> }; vulnerabilities?: Record<string, { severity: string; name: string }> } = {};
try { audit = JSON.parse(execFileSync("npm", ["audit", "--json"], { encoding: "utf8" })); } catch (e) { audit = JSON.parse((e as { stdout: string }).stdout || "{}"); }
const v = audit.metadata?.vulnerabilities ?? {};
for (const x of Object.values(audit.vulnerabilities ?? {})) if (["critical", "high"].includes(x.severity)) hallazgos.push({ severidad: x.severity === "critical" ? "critica" : "alta", tipo: "dependencia", detalle: x.name });

// 2. secretos en archivos versionados
const PATRONES: [RegExp, string][] = [
  [/-----BEGIN (RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/, "llave privada"],
  [/AKIA[0-9A-Z]{16}/, "llave AWS"],
  [/gh[pousr]_[A-Za-z0-9]{36,}/, "token GitHub"],
  [/sk-(live|ant|proj)-[A-Za-z0-9_-]{20,}/, "llave de API"],
  [/EAA[A-Za-z0-9]{60,}/, "token de Meta"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "token Slack"],
  [/postgres(ql)?:\/\/[^:\s/]+:[^@\s'"`$]{6,}@(?!localhost|127\.0\.0\.1)/, "contraseña en URL de base remota"],
  [/^\s*(AHP_SECRETO_SESION|AHP_LLAVE_RESPALDO|SRI_P12_PASSWORD|SRI_P12_B64|WHATSAPP_TOKEN|WHATSAPP_APP_SECRET|UBEREATS_CLIENT_SECRET|PEDIDOSYA_TOKEN(?:_ENTRANTE)?)[ \t]*=[ \t]*\S{8,}/m, "variable sensible con valor"],
];
const archivos = git("ls-files").split("\n").filter(Boolean);
for (const f of archivos) {
  if (/(^|\/)\.env(\.|$)(?!example)/.test(f) || /\.(p12|pfx|pem|key|ahpbak|dump)$/.test(f)) hallazgos.push({ severidad: "critica", tipo: "archivo sensible versionado", detalle: f });
  if (/package-lock\.json$|\.(png|jpg|ico|woff2?)$/.test(f)) continue;
  let t = ""; try { t = readFileSync(f, "utf8"); } catch { continue; }
  for (const [re, nombre] of PATRONES) if (re.test(t)) hallazgos.push({ severidad: "critica", tipo: nombre, detalle: f });
}

// 3. historial
const historia = git("log", "--all", "--name-only", "--pretty=format:").split("\n").filter(Boolean);
for (const f of new Set(historia)) if (/(^|\/)\.env(\.|$)(?!example)|\.(p12|pfx|pem|ahpbak)$/.test(f)) hallazgos.push({ severidad: "critica", tipo: "archivo sensible en el historial", detalle: f });

// 4. rutas de API
const PUBLICAS = new Set(["src/app/api/sesion/route.ts", "src/app/api/t/[token]/route.ts", "src/app/api/webhooks/whatsapp/route.ts", "src/app/api/webhooks/ubereats/route.ts", "src/app/api/webhooks/pedidosya/route.ts", "src/app/api/eventos/route.ts"]);
const rutas = archivos.filter((f) => /^src\/app\/api\/.*route\.ts$/.test(f));
const sinEnvoltorio: string[] = [];
for (const f of rutas) {
  const t = readFileSync(f, "utf8");
  if (PUBLICAS.has(f)) continue;
  const metodos = [...t.matchAll(/export (?:const|async function) (GET|POST|PUT|PATCH|DELETE)\b\s*(=\s*ruta)?/g)];
  if (metodos.some((m) => !m[2])) sinEnvoltorio.push(f);
}
for (const f of sinEnvoltorio) hallazgos.push({ severidad: "alta", tipo: "ruta sin control de sesión/permiso", detalle: f });
// las públicas deben tener su propio control
for (const f of PUBLICAS) {
  const t = readFileSync(f, "utf8");
  if (f.includes("webhooks") && !/423/.test(t)) hallazgos.push({ severidad: "alta", tipo: "webhook sin bloqueo por desactivación", detalle: f });
  if (f.includes("/t/") && !/limitar\(/.test(t)) hallazgos.push({ severidad: "media", tipo: "tracker público sin límite de solicitudes", detalle: f });
  if (f.includes("eventos") && !/sesionActual|validarSesion/.test(t)) hallazgos.push({ severidad: "alta", tipo: "flujo SSE sin sesión", detalle: f });
}

const resumen = {
  fecha: new Date().toISOString(), dependencias: v, archivos_revisados: archivos.length, rutas_api: rutas.length, rutas_publicas: [...PUBLICAS],
  hallazgos, criticos: hallazgos.filter((h) => h.severidad === "critica").length, altos: hallazgos.filter((h) => h.severidad === "alta").length,
};
console.log(JSON.stringify(resumen, null, 2));
if (resumen.criticos || resumen.altos) process.exit(1);
