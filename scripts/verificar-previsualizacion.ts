// Verificación de la PREVISUALIZACIÓN PRIVADA desplegada (AHP-003.1 §3 y §4). Recorre la URL con un navegador real:
// cabeceras de seguridad e indexación, ingreso sin credenciales visibles, las secciones (21 en v0.3) con los 6 roles (permitido
// → carga sin errores; no permitido → «sin acceso»), permisos en la API, un pedido completo de mostrador (cobro,
// cocina en vivo por SSE, despacho, Tracker público y factura SIMULADA), persistencia entre ejecuciones y capturas en
// escritorio, tablet y teléfono.
//
//   AHP_VERIFICAR_URL=https://<servicio>.onrender.com AHP_CLAVE_PRUEBA=<clave de las cuentas ficticias> \
//   AHP_CAPTURAS_DIR=docs/capturas-ahp003-1 npx tsx scripts/verificar-previsualizacion.ts
//
// Escribe datos FICTICIOS (pedidos marcados «Verificación AHP-003.1»). Falla cerrado si el destino no se identifica
// como la previsualización de demostración. La contraseña se recibe por el entorno y no se imprime ni se guarda.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type APIRequestContext, type Browser, type Page, request } from "playwright";
import { SECCIONES } from "../src/lib/navegacion";
import { MATRIZ, ROLES } from "../src/server/seguridad/permisos";

const BASE = (process.env.AHP_VERIFICAR_URL ?? "").replace(/\/$/, "");
const CLAVE = process.env.AHP_CLAVE_PRUEBA ?? "";
const DIR = process.env.AHP_CAPTURAS_DIR ?? "";
const INFORME = process.env.AHP_INFORME ?? "";
const MARCA = "Verificación AHP-003.1";
// Sin contraseña: solo las comprobaciones públicas (cabeceras, robots, webhooks, API sin sesión). No escribe nada.
const SOLO_PUBLICO = process.env.AHP_VERIFICAR_SOLO_PUBLICO === "si";
const H = { "x-ahp": "1", "content-type": "application/json" };
type Fila = { comprobacion: string; resultado: "correcto" | "FALLA" | "no aplica"; detalle?: string };
const filas: Fila[] = [];
const anota = (comprobacion: string, ok: boolean | null, detalle?: string) => {
  filas.push({ comprobacion, resultado: ok == null ? "no aplica" : ok ? "correcto" : "FALLA", ...(detalle ? { detalle } : {}) });
  console.log(`${ok == null ? "·" : ok ? "✓" : "✗"} ${comprobacion}${detalle ? ` — ${detalle}` : ""}`);
};
const correo = (rol: string) => `${rol === "administracion" ? "admin" : rol}@demo.alhorno.test`;

function destinoPermitido(u: string) {
  try { const x = new URL(u); return (x.protocol === "https:" && x.hostname.endsWith(".onrender.com")) || ["localhost", "127.0.0.1"].includes(x.hostname); } catch { return false; }
}

async function api(rol: string): Promise<APIRequestContext> {
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await c.post("/api/sesion", { headers: H, data: { email: correo(rol), clave: CLAVE } });
  if (r.status() !== 200) throw new Error(`No se pudo ingresar como ${rol} (${r.status()}).`);
  return c;
}
async function ok<T>(c: APIRequestContext, metodo: "get" | "post", url: string, data?: unknown): Promise<T> {
  const r = metodo === "get" ? await c.get(url, { headers: H }) : await c.post(url, { headers: H, data });
  if (!r.ok()) throw new Error(`${metodo.toUpperCase()} ${url} → ${r.status()} ${(await r.text()).slice(0, 160)}`);
  return r.json() as Promise<T>;
}
async function ingresar(p: Page, rol: string) {
  await p.goto(BASE + "/ingresar");
  await p.fill("#email", correo(rol));
  await p.fill("#clave", CLAVE);
  await p.locator("form button:not([type=button])").click();
  await p.waitForURL((u) => !u.pathname.startsWith("/ingresar"), { timeout: 30_000 });
}
const captura = async (p: Page, nombre: string) => { if (DIR) await p.screenshot({ path: `${DIR}/${nombre}.png` }); };

async function cabeceras() {
  const r = await fetch(BASE + "/ingresar", { redirect: "manual" });
  const h = r.headers;
  anota("X-Robots-Tag noindex en todas las páginas", /noindex/.test(h.get("x-robots-tag") ?? ""), h.get("x-robots-tag") ?? "ausente");
  anota("Content-Security-Policy con nonce", /nonce-/.test(h.get("content-security-policy") ?? ""));
  const robots = await (await fetch(BASE + "/robots.txt")).text();
  anota("robots.txt prohíbe rastrear todo", /Disallow: \/\s*$/m.test(robots));
  const html = await r.text();
  anota("meta robots noindex", /<meta name="robots" content="noindex/.test(html));
  anota("el ingreso no muestra contraseñas ni accesos de demostración", !/PruebaLocal|Accesos de demostración/i.test(html) && !(CLAVE && html.includes(CLAVE)));
  if (BASE.startsWith("https://")) {
    anota("HSTS", /max-age=\d+/.test(h.get("strict-transport-security") ?? ""));
    const http = await fetch(BASE.replace("https://", "http://") + "/ingresar", { redirect: "manual" }).catch(() => null);
    anota("http:// redirige a https://", Boolean(http && [301, 302, 307, 308].includes(http.status) && (http.headers.get("location") ?? "").startsWith("https://")), String(http?.status ?? "sin respuesta"));
  } else { anota("HSTS", null, "solo con HTTPS"); anota("http:// redirige a https://", null, "solo con HTTPS"); }
  for (const w of ["whatsapp", "pedidosya", "ubereats"]) {
    const s = (await fetch(`${BASE}/api/webhooks/${w}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status;
    anota(`webhook ${w} desactivado (423)`, s === 423, String(s));
  }
  const sinSesion = (await fetch(BASE + "/api/pedidos", { headers: H })).status;
  anota("API sin sesión → 401", sinSesion === 401, String(sinSesion));
  // Versión servida sin credenciales: v0.3 (AHP-004) protege /api/reportes y /api/datos (401); v0.2 no las tiene (404).
  // Es informativa: no cuenta como falla, para que el mismo verificador sirva antes y después del despliegue.
  const rep = (await fetch(BASE + "/api/reportes", { headers: H })).status;
  const dat = (await fetch(BASE + "/api/datos", { headers: H })).status;
  const v03 = rep === 401 && dat === 401;
  console.log(`· versión servida: ${v03 ? "v0.3 (AHP-004)" : rep === 404 ? "v0.2 (anterior a AHP-004)" : "indeterminada"} — /api/reportes ${rep}, /api/datos ${dat}`);
  if (v03) anota("v0.3: reportes y carga de datos exigen sesión", true, `${rep}/${dat}`);
  // Cada intento fallido suma al contador de la cuenta, que se bloquea 15 min al quinto fallo, y solo un ingreso
  // correcto lo pone a cero. Sin la clave real no se puede compensar: el intento se omite para no bloquear «caja».
  if (CLAVE) {
    const intento = (clave: string) => fetch(BASE + "/api/sesion", { method: "POST", headers: { ...H, origin: BASE }, body: JSON.stringify({ email: "caja@demo.alhorno.test", clave }) });
    const malo = (await intento("PruebaLocal-2026")).status;
    const bueno = (await intento(CLAVE)).status; // pone a cero el contador de fallos
    anota("la contraseña del manual NO sirve en la previsualización", malo === 401, `${malo}; ingreso correcto después: ${bueno}`);
  } else {
    anota("la contraseña del manual NO sirve en la previsualización", null, "se omite sin AHP_CLAVE_PRUEBA para no sumar fallos a la cuenta de caja");
  }
}

async function secciones(b: Browser) {
  for (const rol of ROLES) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    const errores: string[] = [];
    p.on("pageerror", (e) => errores.push(e.message));
    p.on("response", (r) => { if (r.status() >= 500) errores.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await ingresar(p, rol);
    let bien = 0, sinAcceso = 0; const malas: string[] = [];
    for (const s of SECCIONES) {
      const permitido = s.permisos.some((x) => (MATRIZ[rol] as readonly string[]).includes(x));
      await p.goto(BASE + s.ruta);
      await p.waitForLoadState("networkidle").catch(() => {});
      const enSinAcceso = new URL(p.url()).pathname === "/sin-acceso";
      if (permitido && !enSinAcceso && (await p.locator("h1").count())) bien++;
      else if (!permitido && enSinAcceso) sinAcceso++;
      else malas.push(s.ruta);
    }
    anota(`${rol}: ${bien} secciones permitidas cargan y ${sinAcceso} no permitidas muestran «sin acceso»`, malas.length === 0 && errores.length === 0, [...malas, ...errores].join(", ") || undefined);
    await ctx.close();
  }
  const cocina = await api("cocina");
  const r = await cocina.get("/api/finanzas", { headers: H });
  anota("permisos en el servidor: cocina no lee finanzas por la API (403)", r.status() === 403, String(r.status()));
  await cocina.dispose();
}

async function circuito(b: Browser) {
  const caja = await api("caja"), cocinaApi = await api("cocina"), despacho = await api("despacho");
  const d = await ok<{ turno: unknown }>(caja, "get", "/api/caja");
  if (!d.turno) await ok(caja, "post", "/api/caja", { accion: "abrir", fondo_centavos: 2000 });
  const cat = await ok<{ productos: { id: string; codigo: string; variantes: { tamano_id: string | null }[] }[]; masas: { id: string }[] }>(caja, "get", "/api/catalogo");
  const m = cat.productos.find((x) => x.codigo === "PZ-MARG") ?? cat.productos[0];
  const item = { producto_id: m.id, tamano_id: m.variantes[0].tamano_id, masa_id: cat.masas[0]?.id, extras: [], cantidad: 1 };

  // tiempo real: la cocina abierta recibe la comanda sin recargar
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await ingresar(p, "cocina");
  await p.goto(BASE + "/cocina");
  const vivo = await p.getByText("Conectado en vivo").waitFor({ timeout: 20_000 }).then(() => true, () => false);
  anota("cocina: «Conectado en vivo» (SSE)", vivo);
  const marca = `${MARCA} ${new Date().toISOString().slice(0, 16)}`;
  const t0 = Date.now();
  const r = await ok<{ id: string; numero: number }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: "domicilio", items: [item], nombre_cliente: marca, direccion_entrega: "Dirección ficticia 123", referencia_entrega: "Prueba" });
  const llego = await p.getByRole("article", { name: `Comanda ${r.numero}` }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
  anota("la comanda aparece en cocina en vivo, sin recargar", llego, llego ? `${Date.now() - t0} ms` : "no llegó en 15 s");
  await captura(p, "previa-1440-cocina-en-vivo");
  await ctx.close();

  const ped = await ok<{ pedido: { total_centavos: string } }>(caja, "get", `/api/pedidos/${r.id}`);
  await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "cobrar", metodo: "efectivo", monto_centavos: Number(ped.pedido.total_centavos), recibido_centavos: Number(ped.pedido.total_centavos) });
  await ok(cocinaApi, "post", `/api/pedidos/${r.id}/accion`, { accion: "en_horno" });
  const t = await ok<{ url: string }>(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "tracker_nuevo" });
  const token = new URL(t.url).pathname.split("/").pop()!;
  await ok(cocinaApi, "post", `/api/pedidos/${r.id}/accion`, { accion: "listo" });
  await ok(despacho, "post", `/api/pedidos/${r.id}/accion`, { accion: "despachar", repartidor: "Repartidor ficticio" });
  const fac = await ok<{ envio?: { estado?: string } }>(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "factura" });
  anota("factura SIMULADA, sin transmisión real", JSON.stringify(fac).includes("simulad"), JSON.stringify(fac.envio ?? {}).slice(0, 120));
  await ok(despacho, "post", `/api/pedidos/${r.id}/accion`, { accion: "confirmar_entrega", evidencia: "Entrega ficticia de verificación" });
  const fin = await ok<{ pedido: { estado: string } }>(caja, "get", `/api/pedidos/${r.id}`);
  anota("circuito mostrador → cobro → cocina → despacho → entregado", fin.pedido.estado === "finalizado", fin.pedido.estado);

  const pub = await request.newContext();
  const tr = await pub.get(`${BASE}/api/t/${token}`);
  const txt = await tr.text();
  anota("Tracker público responde y no expone la dirección", tr.status() === 200 && !txt.includes("Dirección ficticia 123"), String(tr.status()));
  await pub.dispose();

  // persistencia: los pedidos de verificación de ejecuciones anteriores siguen en la base
  const lista = await ok<{ pedidos?: { nombre_cliente?: string }[] } | { nombre_cliente?: string }[]>(caja, "get", `/api/pedidos?buscar=${encodeURIComponent(MARCA)}&vista=historial`);
  const n = (Array.isArray(lista) ? lista : lista.pedidos ?? []).filter((x) => (x.nombre_cliente ?? "").startsWith(MARCA)).length;
  anota("persistencia: pedidos de verificación guardados (esta y anteriores ejecuciones)", n >= 1, `${n} encontrados`);
  await Promise.all([caja, cocinaApi, despacho].map((c) => c.dispose()));
  return token;
}

async function capturas(b: Browser, token: string) {
  if (!DIR) { anota("capturas", null, "AHP_CAPTURAS_DIR no definido"); return; }
  mkdirSync(DIR, { recursive: true });
  const juegos: { nombre: string; viewport: { width: number; height: number }; rol: string; rutas: string[] }[] = [
    { nombre: "1440", viewport: { width: 1440, height: 900 }, rol: "propietaria", rutas: SECCIONES.map((s) => s.ruta) },
    { nombre: "tablet", viewport: { width: 1024, height: 768 }, rol: "propietaria", rutas: ["/pos", "/caja", "/cocina", "/despacho", "/panel"] },
    { nombre: "telefono", viewport: { width: 390, height: 844 }, rol: "propietaria", rutas: ["/pos", "/caja", "/panel", "/pedidos"] },
  ];
  let n = 0;
  for (const j of juegos) {
    const ctx = await b.newContext({ viewport: j.viewport, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto(BASE + "/ingresar"); await captura(p, `previa-${j.nombre}-ingreso`); n++;
    await ingresar(p, j.rol);
    for (const ruta of j.rutas) {
      await p.goto(BASE + ruta); await p.waitForLoadState("networkidle").catch(() => {});
      await captura(p, `previa-${j.nombre}-${ruta.slice(1)}`); n++;
    }
    await p.goto(`${BASE}/t/${token}`); await p.waitForLoadState("networkidle").catch(() => {});
    await captura(p, `previa-${j.nombre}-tracker-publico`); n++;
    await ctx.close();
  }
  anota("capturas en escritorio, tablet y teléfono", true, `${n} en ${DIR}`);
}

// AHP-004 (autorización AHP-004.1, disposiciones 5 y 7): los 18 reportes, edición con aviso a cocina, inventario,
// devolución con tope de reembolso y conciliación de caja. Solo datos ficticios marcados con MARCA.
async function ahp004(b: Browser) {
  const prop = await api("propietaria");
  const cat0 = await prop.get("/api/reportes", { headers: H });
  if (cat0.status() === 404) { anota("AHP-004 (reportes, edición, devoluciones)", null, "el servidor tiene la versión anterior"); await prop.dispose(); return; }
  const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10), desde = new Date(Date.now() - 35 * 86_400_000).toISOString().slice(0, 10);
  // reportes
  const { catalogo } = (await cat0.json()) as { catalogo: { id: string }[] };
  const fallidos: string[] = [];
  for (const r of catalogo) {
    const x = await prop.get(`/api/reportes?id=${r.id}&desde=${desde}&hasta=${hoy}`, { headers: H });
    const j = x.ok() ? ((await x.json()) as { reporte?: { columnas?: unknown[] } }) : null;
    if (!j?.reporte?.columnas?.length) fallidos.push(`${r.id} (${x.status()})`);
  }
  anota(`reportes: ${catalogo.length} del catálogo generan con datos de la base`, catalogo.length === 18 && fallidos.length === 0, fallidos.join(", ") || undefined);
  const xlsx = await prop.get(`/api/reportes?id=estado_resultados&desde=${desde}&hasta=${hoy}&formato=xlsx`, { headers: H });
  const pdf = await prop.get(`/api/reportes?id=ventas_periodo&desde=${desde}&hasta=${hoy}&formato=pdf`, { headers: H });
  anota("reportes: exportación Excel y PDF", xlsx.ok() && (await xlsx.body()).subarray(0, 2).toString() === "PK" && pdf.ok() && (await pdf.body()).subarray(0, 4).toString() === "%PDF");
  const cocina = await api("cocina");
  anota("reportes: cocina sin acceso (403)", (await cocina.get("/api/reportes", { headers: H })).status() === 403);

  // edición controlada con aviso en cocina
  const caja = await api("caja");
  const d = await ok<{ turno: unknown }>(caja, "get", "/api/caja");
  if (!d.turno) await ok(caja, "post", "/api/caja", { accion: "abrir", fondo_centavos: 2000 });
  const cat = await ok<{ productos: { id: string; codigo: string; usa_masa: boolean; variantes: { tamano_id: string | null }[] }[]; masas: { id: string }[] }>(caja, "get", "/api/catalogo");
  const linea = (cod: string) => { const m = cat.productos.find((x) => x.codigo === cod)!; return { producto_id: m.id, tamano_id: m.variantes[0].tamano_id, masa_id: m.usa_masa ? cat.masas[0]?.id ?? null : null, extras: [], cantidad: 1 }; };
  const marca = `${MARCA} edición ${new Date().toISOString().slice(0, 16)}`;
  const r = await ok<{ id: string; numero: number }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: "para_llevar", items: [linea("PZ-MARG")], nombre_cliente: marca });
  type Det = { pedido: { version: number; total_centavos: string; estado: string }; items: { id: string; producto_id: string; tamano_id: string | null; masa_id: string | null; cantidad: number }[]; consumo: unknown[]; versiones: unknown[];
    saldos: { pendiente_centavos: number; devuelto_centavos: number; cobrado_neto_centavos: number }; devolvible: { item_id: string; cantidad: number; disponible: number; neto_centavos: number; descripcion: string }[] | null };
  let det = await ok<Det>(caja, "get", `/api/pedidos/${r.id}`);
  await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "cobrar", metodo: "efectivo", monto_centavos: Number(det.pedido.total_centavos), recibido_centavos: Number(det.pedido.total_centavos), clave_idempotencia: crypto.randomUUID() });
  await ok(cocina, "post", `/api/pedidos/${r.id}/accion`, { accion: "en_horno" });
  const consumoAntes = (await ok<Det>(caja, "get", `/api/pedidos/${r.id}`)).consumo.length;
  det = await ok<Det>(caja, "get", `/api/pedidos/${r.id}`);
  await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "editar", version: det.pedido.version, motivo: "Verificación: el cliente agrega una bebida",
    items: [...det.items.map((i) => ({ item_id: i.id, producto_id: i.producto_id, tamano_id: i.tamano_id, masa_id: i.masa_id, extras: [], cantidad: i.cantidad })), linea("BB-GAS500")] });
  det = await ok<Det>(caja, "get", `/api/pedidos/${r.id}`);
  anota("edición: recotiza, guarda versiones y deja la diferencia por cobrar", det.versiones.length >= 2 && det.saldos.pendiente_centavos > 0, `${det.versiones.length} versiones, pendiente ${det.saldos.pendiente_centavos} ¢`);
  anota("inventario: la edición en horno consume solo lo agregado", det.consumo.length > consumoAntes, `${consumoAntes} → ${det.consumo.length} insumos`);
  const bloqueado = await cocina.post(`/api/pedidos/${r.id}/accion`, { headers: H, data: { accion: "listo" } });
  anota("cocina: «Listo» bloqueado hasta confirmar el cambio (409)", bloqueado.status() === 409, String(bloqueado.status()));
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await ingresar(p, "cocina");
  await p.goto(BASE + "/cocina");
  const tarjeta = p.getByRole("article", { name: `Comanda ${r.numero}` });
  const aviso = await tarjeta.getByRole("alert").filter({ hasText: /Pedido modificado/i }).waitFor({ timeout: 15_000 }).then(() => true, () => false);
  anota("KDS: aviso «Pedido modificado» visible en cocina", aviso);
  await captura(p, "previa-1440-cocina-modificacion");
  // «Listo» ya está visible antes de confirmar: hay que esperar a que la confirmación se guarde, es decir, a que el aviso
  // desaparezca de la tarjeta. Si no, con la latencia de Render el navegador se cerraba antes de enviar «Enterado».
  if (aviso) {
    await tarjeta.getByRole("button", { name: "Enterado" }).click();
    await tarjeta.getByRole("alert").filter({ hasText: /Pedido modificado/i }).waitFor({ state: "detached", timeout: 20_000 }).catch(() => {});
  }
  await ctx.close();
  await ok(cocina, "post", `/api/pedidos/${r.id}/accion`, { accion: "listo" });
  anota("cocina: tras «Enterado» el pedido pasa a listo", true);
  det = await ok<Det>(caja, "get", `/api/pedidos/${r.id}`);
  await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "cobrar", metodo: "efectivo", monto_centavos: det.saldos.pendiente_centavos, recibido_centavos: det.saldos.pendiente_centavos, clave_idempotencia: crypto.randomUUID() });
  await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "entregar_mostrador" });

  // devolución parcial con tope de reembolso
  await ok(prop, "post", "/api/sesion", { accion: "reautenticar", clave: CLAVE });
  det = await ok<Det>(prop, "get", `/api/pedidos/${r.id}`);
  const beb = (det.devolvible ?? []).find((l) => /Gaseosa/i.test(l.descripcion)) ?? (det.devolvible ?? [])[0];
  const exceso = await prop.post(`/api/pedidos/${r.id}/accion`, { headers: H, data: { accion: "devolucion", lineas: [{ item_id: beb.item_id, cantidad: 1 }], motivo: "Verificación: reembolso excesivo",
    destino_insumos: "merma", reembolso: { metodo: "efectivo", monto_centavos: beb.neto_centavos + 500 }, clave_idempotencia: crypto.randomUUID() } });
  anota("devolución: reembolso mayor al valor devuelto rechazado", exceso.status() >= 400 && exceso.status() < 500, String(exceso.status()));
  const clave = crypto.randomUUID();
  const dev = { accion: "devolucion", lineas: [{ item_id: beb.item_id, cantidad: 1 }], motivo: "Verificación: bebida sin gas", destino_insumos: "merma", reembolso: { metodo: "efectivo", monto_centavos: beb.neto_centavos }, clave_idempotencia: clave };
  await ok(prop, "post", `/api/pedidos/${r.id}/accion`, dev);
  await ok(prop, "post", `/api/pedidos/${r.id}/accion`, dev); // repetida: no debe duplicar
  det = await ok<Det>(prop, "get", `/api/pedidos/${r.id}`);
  anota("devolución: registrada una sola vez aunque se repita la solicitud", det.saldos.devuelto_centavos === beb.neto_centavos, `devuelto ${det.saldos.devuelto_centavos} ¢`);

  // caja: conciliación por forma de pago con el reembolso
  const c2 = await ok<{ resumen: { conciliacion?: { metodo: string; reembolsado_centavos: number }[]; transferencias_por_verificar_centavos?: number } | null }>(caja, "get", "/api/caja");
  const ef = c2.resumen?.conciliacion?.find((x) => x.metodo === "efectivo");
  anota("caja: conciliación por forma de pago incluye el reembolso", Boolean(ef && Number(ef.reembolsado_centavos) >= beb.neto_centavos), ef ? `efectivo reembolsado ${ef.reembolsado_centavos} ¢` : "sin conciliación");
  anota("caja: transferencias por verificar separadas del ingreso", typeof c2.resumen?.transferencias_por_verificar_centavos === "number");
  await Promise.all([prop, caja, cocina].map((c) => c.dispose()));
}

(async () => {
  if (!destinoPermitido(BASE)) throw new Error("AHP_VERIFICAR_URL debe ser https://<servicio>.onrender.com o localhost.");
  if (SOLO_PUBLICO) { await cabeceras(); return terminar(); }
  if (CLAVE.length < 16) throw new Error("Define AHP_CLAVE_PRUEBA (la contraseña de las cuentas ficticias de la previsualización).");
  const b = await chromium.launch();
  try {
    // fail-closed: solo se escribe en una instancia que se identifica como demostración
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await ingresar(p, "propietaria");
    await p.goto(BASE + "/panel");
    const esDemo = await p.getByText(/Datos de demostración/).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    await ctx.close();
    if (!esDemo) throw new Error("El destino no se identifica como previsualización de demostración: no se escribe nada.");
    await cabeceras();
    await secciones(b);
    const token = await circuito(b);
    await ahp004(b);
    await capturas(b, token);
  } finally { await b.close(); }
  terminar();
})().catch((e) => { console.error(e.message); process.exit(1); });

function terminar() {
  const fallas = filas.filter((f) => f.resultado === "FALLA").length;
  const informe = { fecha: new Date().toISOString(), url: BASE, correctas: filas.filter((f) => f.resultado === "correcto").length, fallas, filas };
  if (INFORME) writeFileSync(INFORME, JSON.stringify(informe, null, 1) + "\n");
  console.log(`\n${informe.correctas} correctas, ${fallas} fallas`);
  process.exit(fallas ? 1 : 0);
}
