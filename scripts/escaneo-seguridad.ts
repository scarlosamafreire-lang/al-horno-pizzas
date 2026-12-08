// Escaneo de seguridad local y COMPUERTA de entrega (AHP-003 §2). Sin servicios de pago ni envío de código.
// Cada comprobación termina en uno de tres estados, que nunca se confunden:
//   ok            → se ejecutó completa y no encontró nada bloqueante
//   hallazgos     → se ejecutó completa y encontró problemas (se listan; los altos/críticos bloquean)
//   no_ejecutado  → no hubo evidencia válida (herramienta ausente, salida no válida, red caída...). BLOQUEA.
// Comprobaciones:
//  1. Dependencias: `npm audit --json` con informe válido (auditReportVersion y metadata.vulnerabilities).
//  2. Secretos en archivos versionados (contenido actual).
//  3. Secretos en el CONTENIDO de todo el historial de Git (cada línea añadida en cada commit), además de nombres
//     de archivos sensibles alguna vez versionados.
//  4. Rutas de API: todas usan `ruta()` (sesión + permiso + CSRF) salvo las públicas declaradas con su propio control.
//  5. Análisis estático independiente con Semgrep (reglas comunitarias TypeScript, Node, OWASP y secretos;
//     --metrics=off). Los falsos positivos se justifican uno a uno en docs/seguridad/falsos-positivos.json.
//  6. Configuración local: roles de base separados y claves de sesión/respaldo distintas (sin imprimir valores).
// Salida: JSON en consola (sin valores sensibles). Código 0 = todo ok; 1 = hallazgos bloqueantes; 2 = falta evidencia.
// El análisis estático no demuestra que el sistema sea seguro: es una red mínima, no una auditoría integral.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import "./cargar-entorno";

type Severidad = "critica" | "alta" | "media" | "informativa";
type Hallazgo = { severidad: Severidad; tipo: string; detalle: string };
type Estado = { estado: "ok" | "hallazgos" | "no_ejecutado"; motivo?: string; resumen?: unknown; hallazgos: Hallazgo[] };
const comprobaciones: Record<string, Estado> = {};
const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 30 });

function registrar(nombre: string, f: () => Omit<Estado, "estado"> & { estado?: Estado["estado"] }) {
  try {
    const r = f();
    comprobaciones[nombre] = { estado: r.estado ?? (r.hallazgos.length ? "hallazgos" : "ok"), ...r };
  } catch (e) {
    comprobaciones[nombre] = { estado: "no_ejecutado", motivo: (e as Error).message.slice(0, 300), hallazgos: [] };
  }
}

const PATRONES: [RegExp, string][] = [
  [/-----BEGIN (RSA |EC |OPENSSH |ENCRYPTED |DSA )?PRIVATE KEY-----/, "llave privada"],
  [/AKIA[0-9A-Z]{16}/, "llave AWS"],
  [/gh[pousr]_[A-Za-z0-9]{36,}/, "token GitHub"],
  [/github_pat_[A-Za-z0-9_]{40,}/, "token GitHub"],
  [/sk-(live|ant|proj)-[A-Za-z0-9_-]{20,}/, "llave de API"],
  [/EAA[A-Za-z0-9]{60,}/, "token de Meta"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, "token Slack"],
  [/AIza[0-9A-Za-z_-]{35}/, "llave Google"],
  [/postgres(ql)?:\/\/[^:\s/]+:[^@\s'"`$<>]{6,}@(?!localhost|127\.0\.0\.1)/, "contraseña en URL de base remota"],
  [/^\+?\s*(AHP_SECRETO_SESION|AHP_LLAVE_RESPALDO|AHP_CLAVE_DEMO|SRI_P12_PASSWORD|SRI_P12_B64|WHATSAPP_TOKEN|WHATSAPP_APP_SECRET|WHATSAPP_VERIFY_TOKEN|UBEREATS_CLIENT_SECRET|PEDIDOSYA_TOKEN(?:_ENTRANTE)?|AHP_PG_ADMIN_URL)[ \t]*=[ \t]*\S{8,}/m, "variable sensible con valor"],
];
const ARCHIVO_SENSIBLE = /(^|\/)\.env(\.(?!example$)[^/]*)?$|\.(p12|pfx|pem|key|ahpbak|dump|sql\.gz)$/;
const BINARIO = /package-lock\.json$|\.(png|jpe?g|webp|avif|ico|gif|woff2?|ttf|otf|pdf|mp4|webm)$/;

// 1. dependencias ─────────────────────────────────────────────────────────────────────────────────────────────
registrar("dependencias", () => {
  const r = spawnSync("npm", ["audit", "--json"], { encoding: "utf8", maxBuffer: 1 << 28 });
  let audit: { auditReportVersion?: number; metadata?: { vulnerabilities?: Record<string, number>; dependencies?: { total?: number } }; vulnerabilities?: Record<string, { severity: string; name: string }>; error?: unknown };
  try { audit = JSON.parse(r.stdout); } catch { throw new Error(`npm audit no devolvió JSON válido (código ${r.status}).`); }
  if (audit.error || !audit.auditReportVersion || !audit.metadata?.vulnerabilities || typeof audit.metadata.vulnerabilities.total !== "number")
    throw new Error("Informe de npm audit incompleto o con error: no hay evidencia de que el registro respondiera.");
  const h: Hallazgo[] = [];
  for (const x of Object.values(audit.vulnerabilities ?? {})) {
    const sev: Severidad = x.severity === "critical" ? "critica" : x.severity === "high" ? "alta" : x.severity === "moderate" ? "media" : "informativa";
    h.push({ severidad: sev, tipo: "dependencia vulnerable", detalle: `${x.name} (${x.severity})` });
  }
  return { hallazgos: h, resumen: { vulnerabilidades: audit.metadata.vulnerabilities, dependencias: audit.metadata.dependencies?.total } };
});

// 2. secretos en archivos versionados ──────────────────────────────────────────────────────────────────────────
const archivos = git("ls-files").split("\n").filter(Boolean);
registrar("secretos_actuales", () => {
  if (!archivos.length) throw new Error("git ls-files no devolvió archivos.");
  const h: Hallazgo[] = [];
  for (const f of archivos) {
    if (ARCHIVO_SENSIBLE.test(f)) h.push({ severidad: "critica", tipo: "archivo sensible versionado", detalle: f });
    if (BINARIO.test(f) || !existsSync(f)) continue;
    const t = readFileSync(f, "utf8");
    for (const [re, nombre] of PATRONES) if (re.test(t)) h.push({ severidad: "critica", tipo: nombre, detalle: f });
  }
  return { hallazgos: h, resumen: { archivos: archivos.length } };
});

// 3. historial completo (nombres y contenido de cada línea añadida) ────────────────────────────────────────────
registrar("historial", () => {
  const h: Hallazgo[] = [];
  const nombres = new Set(git("log", "--all", "--name-only", "--pretty=format:").split("\n").filter(Boolean));
  for (const f of nombres) if (ARCHIVO_SENSIBLE.test(f)) h.push({ severidad: "critica", tipo: "archivo sensible en el historial", detalle: f });
  const parche = git("log", "--all", "-p", "--no-ext-diff", "--no-color", "-U0", "--pretty=format:@@commit %H");
  let commit = "", archivo = "", lineas = 0;
  for (const l of parche.split("\n")) {
    if (l.startsWith("@@commit ")) { commit = l.slice(9, 17); continue; }
    if (l.startsWith("+++ ")) { archivo = l.slice(6); continue; }
    if (!l.startsWith("+") || BINARIO.test(archivo)) continue;
    lineas++;
    for (const [re, nombre] of PATRONES) if (re.test(l)) h.push({ severidad: "critica", tipo: `${nombre} (historial)`, detalle: `${commit} ${archivo}` });
  }
  const commits = Number(git("rev-list", "--all", "--count").trim());
  if (!commits || !lineas) throw new Error("El historial no se pudo leer.");
  return { hallazgos: h, resumen: { commits, lineas_añadidas_revisadas: lineas } };
});

// 4. rutas de API ──────────────────────────────────────────────────────────────────────────────────────────────
registrar("rutas_api", () => {
  const PUBLICAS = new Set(["src/app/api/sesion/route.ts", "src/app/api/t/[token]/route.ts", "src/app/api/webhooks/whatsapp/route.ts", "src/app/api/webhooks/ubereats/route.ts", "src/app/api/webhooks/pedidosya/route.ts", "src/app/api/eventos/route.ts"]);
  const rutas = archivos.filter((f) => /^src\/app\/api\/.*route\.ts$/.test(f));
  if (!rutas.length) throw new Error("No se encontraron rutas de API.");
  const h: Hallazgo[] = [];
  for (const f of rutas) {
    if (PUBLICAS.has(f)) continue;
    const metodos = [...readFileSync(f, "utf8").matchAll(/export (?:const|async function) (GET|POST|PUT|PATCH|DELETE)\b\s*(=\s*ruta)?/g)];
    if (!metodos.length || metodos.some((m) => !m[2])) h.push({ severidad: "alta", tipo: "ruta sin control de sesión/permiso", detalle: f });
  }
  for (const f of PUBLICAS) {
    const t = readFileSync(f, "utf8");
    if (f.includes("webhooks") && !/423/.test(t)) h.push({ severidad: "alta", tipo: "webhook sin bloqueo por desactivación", detalle: f });
    if (f.includes("/t/") && !/limitar\(/.test(t)) h.push({ severidad: "media", tipo: "tracker público sin límite de solicitudes", detalle: f });
    if (f.includes("eventos") && !(/sesionActual/.test(t) && /validarSesion/.test(t))) h.push({ severidad: "alta", tipo: "flujo SSE sin sesión o sin revalidación", detalle: f });
    if (f.includes("sesion/route") && !/x-ahp/.test(t)) h.push({ severidad: "alta", tipo: "sesión sin protección CSRF", detalle: f });
  }
  return { hallazgos: h, resumen: { rutas: rutas.length, publicas: [...PUBLICAS] } };
});

// 5. Semgrep ───────────────────────────────────────────────────────────────────────────────────────────────────
registrar("semgrep", () => {
  const ver = spawnSync("semgrep", ["--version"], { encoding: "utf8" });
  if (ver.status !== 0) throw new Error("Semgrep no está instalado (pip install semgrep). Sin él no hay análisis estático independiente.");
  const args = ["scan", "--metrics=off", "--json", "-q", "--config", "p/typescript", "--config", "p/nodejsscan", "--config", "p/secrets", "--config", "p/owasp-top-ten",
    "--exclude", "node_modules", "--exclude", ".next*", "src", "scripts", "tests"];
  const r = spawnSync("semgrep", args, { encoding: "utf8", maxBuffer: 1 << 28, timeout: 600_000 });
  let d: { results?: { check_id: string; path: string; start: { line: number }; extra: { severity: string } }[]; errors?: unknown[]; paths?: { scanned?: string[] } };
  try { d = JSON.parse(r.stdout); } catch { throw new Error(`Semgrep no devolvió JSON válido (código ${r.status}); ¿sin acceso a las reglas?`); }
  if (!d.results || !d.paths?.scanned?.length) throw new Error("Semgrep no analizó archivos.");
  if (d.errors?.length) throw new Error(`Semgrep informó ${d.errors.length} errores de ejecución.`);
  const fp: { regla: string; archivo: string; justificacion: string }[] = existsSync("docs/seguridad/falsos-positivos.json") ? JSON.parse(readFileSync("docs/seguridad/falsos-positivos.json", "utf8")) : [];
  const h: Hallazgo[] = [];
  let justificados = 0;
  for (const x of d.results) {
    const regla = x.check_id.split(".").pop()!;
    if (fp.some((f) => f.regla === regla && f.archivo === x.path && f.justificacion.length > 20)) { justificados++; continue; }
    h.push({ severidad: x.extra.severity === "ERROR" ? "alta" : "media", tipo: `semgrep:${regla}`, detalle: `${x.path}:${x.start.line}` });
  }
  return { hallazgos: h, resumen: { version: ver.stdout.trim(), archivos: d.paths.scanned.length, resultados: d.results.length, justificados } };
});

// 6. configuración local ───────────────────────────────────────────────────────────────────────────────────────
registrar("configuracion", () => {
  const h: Hallazgo[] = [];
  const e = process.env;
  if (!e.DATABASE_URL || !e.DATABASE_URL_MIGRACION) throw new Error("Faltan DATABASE_URL o DATABASE_URL_MIGRACION.");
  if (new URL(e.DATABASE_URL).username === new URL(e.DATABASE_URL_MIGRACION).username) h.push({ severidad: "alta", tipo: "un solo rol de base", detalle: "la aplicación usa el mismo rol que las migraciones" });
  if (!e.AHP_LLAVE_RESPALDO || !e.AHP_SECRETO_SESION) h.push({ severidad: "media", tipo: "claves sin definir", detalle: "AHP_LLAVE_RESPALDO o AHP_SECRETO_SESION" });
  else if (e.AHP_LLAVE_RESPALDO === e.AHP_SECRETO_SESION) h.push({ severidad: "alta", tipo: "claves compartidas", detalle: "respaldo y sesiones usan la misma clave" });
  for (const k of ["SRI_TRANSMISION_HABILITADA", "SRI_PRODUCCION_HABILITADA", "WHATSAPP_HABILITADO", "PEDIDOSYA_HABILITADO", "UBEREATS_HABILITADO"])
    if ((e[k] ?? "no") !== "no") h.push({ severidad: "alta", tipo: "integración real activada sin autorización", detalle: k });
  return { hallazgos: h, resumen: { ambiente: e.AHP_AMBIENTE ?? "(ausente → producción)" } };
});

const todos = Object.values(comprobaciones).flatMap((c) => c.hallazgos);
const sinEvidencia = Object.entries(comprobaciones).filter(([, c]) => c.estado === "no_ejecutado").map(([n]) => n);
const resumen = {
  fecha: new Date().toISOString(),
  compuerta: sinEvidencia.length ? "BLOQUEADA: falta evidencia" : todos.some((h) => h.severidad === "critica" || h.severidad === "alta") ? "BLOQUEADA: hallazgos" : "superada",
  sin_evidencia: sinEvidencia,
  criticos: todos.filter((h) => h.severidad === "critica").length, altos: todos.filter((h) => h.severidad === "alta").length,
  medios: todos.filter((h) => h.severidad === "media").length,
  comprobaciones,
};
console.log(JSON.stringify(resumen, null, 2));
process.exit(sinEvidencia.length ? 2 : resumen.criticos || resumen.altos ? 1 : 0);
