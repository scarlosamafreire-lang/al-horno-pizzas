// Capturas de pantalla de cada módulo para docs/capturas (entorno local, datos ficticios).
// Antes crea pedidos de demostración en varios estados para que las pantallas no salgan vacías.
//   npm run db:reset && npm run dev   (en otra terminal)   →   npm run capturas
import { chromium, request, type APIRequestContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.AHP_URL ?? "http://localhost:3000";
const CLAVE = "PruebaLocal-2026";
const H = { "x-ahp": "1", "content-type": "application/json" };
const DIR = process.env.AHP_CAPTURAS_DIR ?? "docs/capturas";
// Matriz multi-dispositivo (AHP-003 §7.4): pantallas principales en cinco tamaños.
const MATRIZ = process.env.AHP_CAPTURAS_MATRIZ === "1";
const TAMANOS = [[1600, 900], [1440, 900], [1024, 768], [768, 1024], [390, 844], [360, 780]] as const;
const PRINCIPALES = ["panel", "pos", "caja", "pedidos", "cocina", "despacho", "menu", "inventario", "finanzas", "facturacion"];
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);

async function sesion(cuenta: string) {
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await c.post("/api/sesion", { headers: H, data: { email: `${cuenta}@demo.alhorno.test`, clave: CLAVE } });
  if (!r.ok()) throw new Error(`ingreso ${cuenta}: ${r.status()}`);
  return c;
}
async function llamar<T = Record<string, unknown>>(c: APIRequestContext, url: string, data?: unknown): Promise<T> {
  const r = data === undefined ? await c.get(url, { headers: H }) : await c.post(url, { headers: H, data });
  const j = await r.json().catch(() => ({}));
  if (!r.ok()) throw new Error(`${url}: ${r.status()} ${JSON.stringify(j)}`);
  return j as T;
}

async function sembrarEscena() {
  const caja = await sesion("caja"), cocina = await sesion("cocina"), prop = await sesion("propietaria");
  const c = await llamar<{ turno: unknown }>(caja, "/api/caja");
  if (!c.turno) await llamar(caja, "/api/caja", { accion: "abrir", fondo_centavos: 5000 });
  const cat = await llamar<{ productos: { id: string; codigo: string; usa_masa: boolean; variantes: { tamano_id: string | null }[] }[]; masas: { id: string }[]; extras: { id: string; codigo: string }[] }>(caja, "/api/catalogo");
  const prod = (cod: string, t = 1) => { const p = cat.productos.find((x) => x.codigo === cod)!; return { producto_id: p.id, tamano_id: p.variantes[Math.min(t, p.variantes.length - 1)].tamano_id, masa_id: p.usa_masa ? cat.masas[0].id : null, extras: [], cantidad: 1 }; };
  const nuevo = async (d: Record<string, unknown>) => (await llamar<{ id: string }>(caja, "/api/pedidos", d)).id;
  const total = async (id: string) => Number((await llamar<{ pedido: { total_centavos: string } }>(caja, `/api/pedidos/${id}`)).pedido.total_centavos);

  // finalizados y cobrados (para panel y finanzas)
  for (const [m, x] of [["para_llevar", {}], ["servir", { mesa: "5" }], ["retirar", { referencia_retiro: "Cliente demo" }]] as const) {
    const id = await nuevo({ canal: "mostrador", modalidad: m, items: [prod("PZ-PEPP", 2), prod("BB-GAS500", 0)], ...x });
    await llamar(caja, `/api/pedidos/${id}/accion`, { accion: "cobrar", metodo: m === "servir" ? "tarjeta" : "efectivo", monto_centavos: await total(id), recibido_centavos: 5000 });
    await llamar(cocina, `/api/pedidos/${id}/accion`, { accion: "en_horno" });
    await llamar(cocina, `/api/pedidos/${id}/accion`, { accion: "listo" });
    await llamar(caja, `/api/pedidos/${id}/accion`, { accion: { para_llevar: "entregar_mostrador", servir: "servir", retirar: "retirar" }[m] });
    if (m === "servir") await llamar(caja, `/api/pedidos/${id}/accion`, { accion: "factura", comprador: { tipo: "consumidor_final" } });
  }
  // en cocina
  const enHorno = await nuevo({ canal: "mostrador", modalidad: "servir", mesa: "2", items: [prod("PZ-MARG", 2), prod("PZ-HAWA", 1)], notas: "Mesa con niños: cortar en 8" });
  await llamar(cocina, `/api/pedidos/${enHorno}/accion`, { accion: "en_horno" });
  await nuevo({ canal: "mostrador", modalidad: "para_llevar", items: [prod("PZ-VEGE", 1)], nombre_cliente: "Cliente demo" });
  // WhatsApp esperando verificación y otro ya pagado en preparación
  const wa1 = await nuevo({ canal: "whatsapp", modalidad: "domicilio", items: [prod("PZ-PEPP", 2)], direccion_entrega: "Calle Ficticia 45 y Demo", referencia_entrega: "Casa blanca" });
  const wa2 = await nuevo({ canal: "whatsapp", modalidad: "retirar", items: [prod("PZ-MARG", 1)], referencia_retiro: "Cliente demo WA" });
  await llamar(caja, `/api/pedidos/${wa2}/accion`, { accion: "verificar_transferencia", banco: "Banco Ficticio Uno", referencia: `DEMO${Date.now() % 100000}`, fecha_abono: hoy(), monto_centavos: await total(wa2) });
  void wa1;
  // plataformas: uno por aceptar, uno con mapeo incompleto, uno listo para despacho
  await llamar(caja, "/api/canales", { accion: "externo_simular", canal: "pedidosya", pedido: { id_externo: `PY-${Date.now()}`, local_externo: "LOCAL-DEMO", tipo_entrega: "delivery", items: [{ codigo: "PY-MARG-M", cantidad: 2 }], total_centavos: 2100, pagado: true } });
  await llamar(caja, "/api/canales", { accion: "externo_simular", canal: "ubereats", pedido: { id_externo: `UE-${Date.now()}`, local_externo: "LOCAL-DEMO", tipo_entrega: "pickup", items: [{ codigo: "UE-sin-mapear", cantidad: 1 }], total_centavos: 1200, pagado: true } });
  const ue = await llamar<{ id: string }>(caja, "/api/canales", { accion: "externo_simular", canal: "ubereats", pedido: { id_externo: `UE-${Date.now()}-b`, local_externo: "LOCAL-DEMO", tipo_entrega: "delivery", items: [{ codigo: "UE-pepp-familiar", cantidad: 1 }], total_centavos: 1650, pagado: true } });
  await llamar(caja, `/api/pedidos/${ue.id}/accion`, { accion: "aceptar" });
  await llamar(cocina, `/api/pedidos/${ue.id}/accion`, { accion: "listo" });
  // conversación de WhatsApp en el simulador
  const tel = "+593990001234";
  for (const t of ["hola", "1", "2", "1", "0", "2", "1", "1"]) await llamar(caja, "/api/canales", { accion: "whatsapp_simular", telefono: tel, texto: t });
  await llamar(caja, "/api/canales", { accion: "whatsapp_simular", telefono: tel, texto: "", imagen: true });
  // impresora de cocina sin papel → trabajo con error
  await llamar(prop, "/api/impresion", { accion: "estado_simulado", impresora: "cocina", estado: "sin_papel" }).catch(() => null);
  await nuevo({ canal: "mostrador", modalidad: "para_llevar", items: [prod("PZ-MARG", 0)] });
  await llamar(prop, "/api/impresion", { accion: "estado_simulado", impresora: "cocina", estado: "lista" }).catch(() => null);
  // gasto y campaña
  await llamar(prop, "/api/finanzas", { accion: "gasto", fecha: hoy(), categoria: "servicios", descripcion: "Gas del horno (ficticio)", monto_centavos: 4500, metodo: "transferencia" }).catch(() => null);
  for (const x of [caja, cocina, prop]) await x.dispose();
  return { enHorno };
}

async function foto(p: Page, ruta: string, nombre: string, esperar = 1800) {
  await p.goto(BASE + ruta);
  await p.waitForTimeout(esperar);
  await p.screenshot({ path: `${DIR}/${nombre}.png` });
  console.log(`${DIR}/${nombre}.png`);
}

async function entrar(p: Page, cuenta: string) {
  await p.goto(BASE + "/ingresar");
  await p.fill("#email", `${cuenta}@demo.alhorno.test`);
  await p.fill("#clave", CLAVE);
  await p.locator("form button:not([type=button])").click();
  await p.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
}

(async () => {
  mkdirSync(DIR, { recursive: true });
  await sembrarEscena();
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await foto(p, "/ingresar", "00-ingreso");
  await entrar(p, "propietaria");
  const rutas = ["panel", "pos", "caja", "pedidos", "cocina", "despacho", "tracker", "canales", "impresion", "menu", "recetas", "inventario", "compras", "finanzas", "facturacion", "clientes", "usuarios", "auditoria", "configuracion"];
  for (const [i, r] of rutas.entries()) await foto(p, `/${r}`, `${String(i + 1).padStart(2, "0")}-${r}`);
  // ficha de un pedido y configurador del POS
  await p.goto(BASE + "/caja"); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /^Abrir pedido/ }).first().click(); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${DIR}/20-ficha-pedido.png` }); console.log(`${DIR}/20-ficha-pedido.png`);
  await p.goto(BASE + "/pos"); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /^Pepperoni/ }).click(); await p.waitForTimeout(800);
  await p.screenshot({ path: `${DIR}/21-pos-configurador.png` }); console.log(`${DIR}/21-pos-configurador.png`);
  // pestañas de canales
  await p.goto(BASE + "/canales"); await p.waitForTimeout(1500);
  for (const [t, n] of [["PedidosYa y Uber Eats", "22-canales-plataformas"], ["Eventos", "23-canales-eventos"]] as const) {
    await p.getByRole("tab", { name: new RegExp(`^${t}`) }).click().catch(() => null); await p.waitForTimeout(800);
    await p.screenshot({ path: `${DIR}/${n}.png` }); console.log(`${DIR}/${n}.png`);
  }
  await ctx.close();
  // tablet en cocina y teléfono en caja
  const tab = await b.newContext({ viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, hasTouch: true });
  const pt = await tab.newPage(); await entrar(pt, "cocina"); await foto(pt, "/cocina", "30-tablet-cocina"); await tab.close();
  const tel = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pm = await tel.newPage(); await entrar(pm, "caja");
  await foto(pm, "/pos", "31-telefono-pos"); await foto(pm, "/caja", "32-telefono-caja");
  // Tracker público en teléfono
  const caja = await sesion("caja");
  const lista = await llamar<{ pedidos: { id: string; canal: string; modalidad: string; estado: string }[] }>(caja, "/api/pedidos?vista=activos");
  const wa = lista.pedidos.find((x) => x.canal === "whatsapp" && x.estado === "en_preparacion") ?? lista.pedidos[0];
  const t = await llamar<{ url: string }>(caja, `/api/pedidos/${wa.id}/accion`, { accion: "tracker_nuevo" });
  const anon = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const pa = await anon.newPage(); await foto(pa, new URL(t.url).pathname, "33-telefono-tracker-publico");
  if (MATRIZ) {
    for (const [w, h] of TAMANOS) {
      const movil = w < 500;
      const cx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: movil, hasTouch: w < 1100 });
      const pg = await cx.newPage(); await entrar(pg, "propietaria");
      for (const r of PRINCIPALES) await foto(pg, `/${r}`, `m-${w}x${h}-${r}`);
      await cx.close();
      const an = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: movil, hasTouch: w < 1100 });
      const pa2 = await an.newPage(); await foto(pa2, new URL(t.url).pathname, `m-${w}x${h}-tracker-publico`); await an.close();
    }
  }
  await caja.dispose(); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
