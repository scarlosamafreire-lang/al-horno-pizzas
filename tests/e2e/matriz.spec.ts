// Extremo a extremo por la API real del servidor (sesiones, cookies, CSRF y permisos incluidos):
// 4 canales × 4 modalidades. Las combinaciones no admitidas deben rechazarse; las válidas terminan en su cierre propio.
import { expect, test, type APIRequestContext } from "@playwright/test";
import { api, falla, H, itemMargarita, ok, turnoAbierto, BASE } from "./apoyo";

const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const CIERRE: Record<string, { accion: string; cierre: string }> = {
  para_llevar: { accion: "entregar_mostrador", cierre: "entregado_mostrador" }, servir: { accion: "servir", cierre: "servido" },
  retirar: { accion: "retirar", cierre: "retirado" }, domicilio: { accion: "despachar", cierre: "entregado_domicilio" },
};
const extra = (m: string) => m === "servir" ? { mesa: "7" } : m === "domicilio" ? { direccion_entrega: "Dirección ficticia 123 y demo", referencia_entrega: "Portón verde" } : m === "retirar" ? { referencia_retiro: "Cliente demo" } : {};

let caja: APIRequestContext, cocina: APIRequestContext, despacho: APIRequestContext;
test.beforeAll(async () => { await turnoAbierto(); [caja, cocina, despacho] = await Promise.all([api("caja"), api("cocina"), api("despacho")]); });
test.afterAll(async () => { await Promise.all([caja, cocina, despacho].map((c) => c.dispose())); });

async function cocinarYCerrar(id: string, modalidad: string) {
  await ok(cocina, "post", `/api/pedidos/${id}/accion`, { accion: "en_horno" });
  await ok(cocina, "post", `/api/pedidos/${id}/accion`, { accion: "listo" });
  await ok(despacho, "post", `/api/pedidos/${id}/accion`, { accion: CIERRE[modalidad].accion, repartidor: "Repartidor demo" });
  if (modalidad === "domicilio") {
    await falla(despacho, `/api/pedidos/${id}/accion`, { accion: "confirmar_entrega", evidencia: "" }, 400);
    await ok(despacho, "post", `/api/pedidos/${id}/accion`, { accion: "confirmar_entrega", evidencia: "Recibió cliente demo, código 1234" });
  }
  const d = await ok<{ pedido: { estado: string; cierre: string; canal: string; modalidad: string } }>(caja, "get", `/api/pedidos/${id}`);
  expect(d.pedido).toMatchObject({ estado: "finalizado", cierre: CIERRE[modalidad].cierre, modalidad });
  return d.pedido;
}

test.describe("mostrador × 4 modalidades", () => {
  for (const m of ["para_llevar", "servir", "retirar", "domicilio"]) test(`mostrador · ${m}`, async () => {
    const item = await itemMargarita(caja);
    const r = await ok<{ id: string }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: m, items: [item], ...extra(m) });
    const d = await ok<{ pedido: { estado: string; total_centavos: string } }>(caja, "get", `/api/pedidos/${r.id}`);
    expect(d.pedido.estado).toBe("en_preparacion"); // mostrador: comanda inmediata, no exige transferencia
    await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "cobrar", metodo: "efectivo", monto_centavos: Number(d.pedido.total_centavos), recibido_centavos: 2000 });
    await cocinarYCerrar(r.id, m);
  });
  test("servir sin mesa y domicilio sin dirección se rechazan", async () => {
    const item = await itemMargarita(caja);
    await falla(caja, "/api/pedidos", { canal: "mostrador", modalidad: "servir", items: [item] }, 400);
    await falla(caja, "/api/pedidos", { canal: "mostrador", modalidad: "domicilio", items: [item] }, 400);
  });
});

test.describe("WhatsApp", () => {
  for (const m of ["retirar", "domicilio"]) test(`whatsapp · ${m}: transferencia verificada por caja, comanda única`, async () => {
    const item = await itemMargarita(caja);
    const r = await ok<{ id: string }>(caja, "post", "/api/pedidos", { canal: "whatsapp", modalidad: m, items: [item], ...extra(m) });
    const d = await ok<{ pedido: { estado: string; total_centavos: string } }>(caja, "get", `/api/pedidos/${r.id}`);
    expect(d.pedido.estado).toBe("pendiente_pago");
    await falla(cocina, `/api/pedidos/${r.id}/accion`, { accion: "en_horno" }, 409);
    await falla(cocina, `/api/pedidos/${r.id}/accion`, { accion: "verificar_transferencia", banco: "Banco Ficticio Uno", referencia: "X", fecha_abono: hoy(), monto_centavos: 1 }, 403);
    const ref = `E2E${Date.now()}${m.length}`;
    await falla(caja, `/api/pedidos/${r.id}/accion`, { accion: "verificar_transferencia", banco: "Banco Ficticio Uno", referencia: ref, fecha_abono: hoy(), monto_centavos: Number(d.pedido.total_centavos) - 1 }, 400);
    await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "verificar_transferencia", banco: "Banco Ficticio Uno", referencia: ref, fecha_abono: hoy(), monto_centavos: Number(d.pedido.total_centavos) });
    await falla(caja, `/api/pedidos/${r.id}/accion`, { accion: "verificar_transferencia", banco: "Banco Ficticio Uno", referencia: ref + "B", fecha_abono: hoy(), monto_centavos: Number(d.pedido.total_centavos) }, 409);
    const det = await ok<{ impresion: { tipo: string; es_copia: boolean }[] }>(caja, "get", `/api/pedidos/${r.id}`);
    expect(det.impresion.filter((t) => t.tipo === "comanda" && !t.es_copia).length).toBe(1);
    await cocinarYCerrar(r.id, m);
  });
  for (const m of ["para_llevar", "servir"]) test(`whatsapp · ${m} no se admite`, async () => {
    await falla(caja, "/api/pedidos", { canal: "whatsapp", modalidad: m, items: [await itemMargarita(caja)], ...extra(m) }, 400);
  });
  test("bot simulado: conversación, captura que no confirma, mensaje de estado", async () => {
    const tel = `+5939${String(Date.now()).slice(-8)}`;
    const env = (texto: string, imagen = false) => ok<{ respuestas: string[] }>(caja, "post", "/api/canales", { accion: "whatsapp_simular", telefono: tel, texto, imagen });
    expect((await env("hola")).respuestas[0]).toMatch(/Elige un producto/);
    for (const t of ["1", "1", "1", "0", "2", "1"]) await env(t);
    const fin = await env("1");
    expect(fin.respuestas[0]).toMatch(/registrado/);
    expect((await env("", true)).respuestas[0]).toMatch(/no confirma el pago/);
  });
});

test.describe("plataformas (adaptadores desactivados; simulador y contingencia manual)", () => {
  for (const canal of ["pedidosya", "ubereats"] as const) for (const tipo of ["pickup", "delivery"] as const) {
    const m = tipo === "pickup" ? "retirar" : "domicilio";
    test(`${canal} · ${m}: reenvío idempotente, aceptar sin transferencia, cierre propio`, async () => {
      const codigo = canal === "pedidosya" ? "PY-MARG-M" : "UE-marg-mediana";
      const idExt = `${canal}-${tipo}-${Date.now()}`;
      const pedido = { id_externo: idExt, local_externo: "LOCAL-DEMO", tipo_entrega: tipo, items: [{ codigo, cantidad: 1 }], total_centavos: 1050, pagado: true };
      const a = await ok<{ id: string }>(caja, "post", "/api/canales", { accion: "externo_simular", canal, id_evento: `ev-${idExt}`, pedido });
      const b = await ok<{ duplicado: boolean; pedido_id: string }>(caja, "post", "/api/canales", { accion: "externo_simular", canal, id_evento: `ev-${idExt}`, pedido });
      expect(b).toMatchObject({ duplicado: true, pedido_id: a.id });
      // contingencia manual con el mismo identificador externo: se rechaza, no crea un segundo pedido
      await falla(caja, "/api/canales", { accion: "externo_manual", canal, pedido }, 409);
      await ok(caja, "post", `/api/pedidos/${a.id}/accion`, { accion: "aceptar" });
      await falla(caja, `/api/pedidos/${a.id}/accion`, { accion: "cobrar", metodo: "efectivo", monto_centavos: 1050 }, 400);
      const p = await cocinarYCerrar(a.id, m);
      expect(p.canal).toBe(canal);
    });
  }
  test("contingencia: caja registra a mano un pedido que el adaptador no recibió", async () => {
    const idExt = `MANUAL-${Date.now()}`;
    const r = await ok<{ id: string }>(caja, "post", "/api/canales", { accion: "externo_manual", canal: "pedidosya",
      pedido: { id_externo: idExt, local_externo: "LOCAL-DEMO", tipo_entrega: "pickup", items: [{ codigo: "PY-MARG-M", cantidad: 1 }], total_centavos: 1050, pagado: true } });
    const d = await ok<{ pedido: { ingreso_manual: boolean; estado: string; id_externo: string } }>(caja, "get", `/api/pedidos/${r.id}`);
    expect(d.pedido).toMatchObject({ ingreso_manual: true, estado: "recibido", id_externo: idExt });
    await falla(caja, "/api/canales", { accion: "externo_manual", canal: "pedidosya", pedido: { id_externo: idExt, local_externo: "LOCAL-DEMO", tipo_entrega: "pickup", items: [{ codigo: "PY-MARG-M", cantidad: 1 }], total_centavos: 1050, pagado: true } }, 409);
  });
  for (const canal of ["pedidosya", "ubereats"]) for (const m of ["para_llevar", "servir"]) test(`${canal} · ${m} no se admite`, async () => {
    await falla(caja, "/api/pedidos", { canal, modalidad: m, items: [await itemMargarita(caja)], id_externo: `x-${Date.now()}`, ...extra(m) }, 400);
  });
});

test.describe("seguridad y permisos de punta a punta", () => {
  test("sin sesión: 401; sin cabecera de la aplicación: 403; rol sin permiso: 403 y página bloqueada", async ({ page }) => {
    const r = await page.request.get("/api/pedidos", { headers: H });
    expect(r.status()).toBe(401);
    const sinCabecera = await caja.post("/api/pedidos", { data: { canal: "mostrador" }, headers: { "content-type": "application/json" } });
    expect(sinCabecera.status()).toBe(403);
    const origenAjeno = await caja.post("/api/pedidos", { data: { canal: "mostrador" }, headers: { ...H, origin: "https://atacante.example" } });
    expect(origenAjeno.status()).toBe(403);
    expect((await cocina.get("/api/finanzas", { headers: H })).status()).toBe(403);
    expect((await despacho.get("/api/usuarios", { headers: H })).status()).toBe(403);
    expect((await cocina.post("/api/configuracion", { headers: H, data: {} })).status()).toBe(403);
    await page.goto("/ingresar");
    await page.fill("#email", "cocina@demo.alhorno.test");
    await page.fill("#clave", "PruebaLocal-2026");
    await page.locator("form button:not([type=button])").click();
    await page.waitForURL(/\/cocina/);
    await page.goto("/finanzas");
    await expect(page).toHaveURL(/sin-acceso/);
  });
  test("webhooks reales desactivados responden 423 y no crean pedidos", async ({ request }) => {
    for (const w of ["whatsapp", "ubereats", "pedidosya"]) {
      const r = await request.post(`/api/webhooks/${w}`, { data: { prueba: true } });
      expect(r.status(), w).toBe(423);
    }
  });
  test("Tracker público: no expone datos personales; enlace revocado deja de funcionar", async ({ request }) => {
    const item = await itemMargarita(caja);
    const r = await ok<{ id: string }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: "domicilio", items: [item], nombre_cliente: "Nombre Privado Demo", direccion_entrega: "Dirección Privada 999 demo" });
    const t = await ok<{ url: string }>(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "tracker_nuevo" });
    const token = new URL(t.url).pathname.split("/").pop()!;
    const pub = await request.get(`/api/t/${token}`);
    expect(pub.status()).toBe(200);
    const txt = await pub.text();
    expect(txt).not.toContain("Nombre Privado");
    expect(txt).not.toContain("Dirección Privada");
    const html = await (await request.get(`/t/${token}`)).text();
    expect(html).not.toContain("Dirección Privada");
    await ok(caja, "post", `/api/pedidos/${r.id}/accion`, { accion: "tracker_revocar" });
    expect((await request.get(`/api/t/${token}`)).status()).toBe(404);
    // caja no puede cancelar un pedido ya en producción; la propietaria sí (queda merma trazable)
    await falla(caja, `/api/pedidos/${r.id}/accion`, { accion: "cancelar", motivo: "Prueba de privacidad" }, 403);
    const prop = await api("propietaria");
    await ok(prop, "post", `/api/pedidos/${r.id}/accion`, { accion: "cancelar", motivo: "Prueba de privacidad" });
    await prop.dispose();
  });
  test("sesiones: cerrar, bloquear o revocar corta también un flujo en vivo (SSE) ya conectado", async () => {
    const leerHasta = async (cookie: string, accion: () => Promise<void>) => {
      const ctl = new AbortController();
      const r = await fetch(`${BASE}/api/eventos`, { headers: { cookie }, signal: ctl.signal });
      expect(r.status).toBe(200);
      const lector = r.body!.getReader();
      await lector.read(); // «retry:» inicial: el flujo está abierto
      const t0 = Date.now();
      await accion();
      let texto = "", fin = false;
      const limite = setTimeout(() => ctl.abort(), 15_000);
      try { while (!fin) { const { value, done } = await lector.read(); if (done) fin = true; else texto += new TextDecoder().decode(value); } }
      catch { /* abortado por tiempo */ } finally { clearTimeout(limite); }
      return { texto, fin, ms: Date.now() - t0 };
    };
    const cookieDe = async (c: APIRequestContext) => (await c.storageState()).cookies.map((k) => `${k.name}=${k.value}`).join("; ");
    // 1) salir (DELETE /api/sesion)
    const a = await api("caja");
    const r1 = await leerHasta(await cookieDe(a), async () => { expect((await a.delete("/api/sesion", { headers: H })).status()).toBe(200); });
    expect(r1.fin, "el flujo debe cerrarse").toBe(true);
    expect(r1.texto).toContain("event: sesion");
    // 2) bloqueo rápido
    const b = await api("caja");
    const r2 = await leerHasta(await cookieDe(b), async () => { await ok(b, "post", "/api/sesion", { accion: "bloquear" }); });
    expect(r2.fin).toBe(true);
    // 3) revocación por cambio de permisos hecho por la propietaria (requiere reautenticación)
    const d = await api("despacho");
    const yo = await ok<{ usuario: { id: string } }>(d, "get", "/api/sesion");
    const prop = await api("propietaria");
    const r3 = await leerHasta(await cookieDe(d), async () => {
      await falla(prop, "/api/usuarios", { accion: "actualizar", id: yo.usuario.id, rol: "consulta" }, 401); // sin contraseña reciente: bloqueado
      await ok(prop, "post", "/api/sesion", { accion: "reautenticar", clave: "PruebaLocal-2026" });
      await ok(prop, "post", "/api/usuarios", { accion: "actualizar", id: yo.usuario.id, rol: "consulta" });
    });
    expect(r3.fin).toBe(true);
    expect((await d.get("/api/pedidos", { headers: H })).status()).toBe(401);
    await ok(prop, "post", "/api/usuarios", { accion: "actualizar", id: yo.usuario.id, rol: "despacho" });
    for (const c of [a, b, d, prop]) await c.dispose();
  });
  test("accesos de demostración y simuladores: ocultos en el ingreso cuando no se piden", async ({ page }) => {
    await page.goto("/ingresar");
    await expect(page.getByText("PruebaLocal-2026")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Caja", exact: true })).toHaveCount(0);
  });
  test("cabeceras de seguridad en las páginas", async ({ request }) => {
    const r = await request.get(`${BASE}/ingresar`);
    const csp = r.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(/script-src[^;]*'nonce-/);
    expect(r.headers()["x-frame-options"] ?? csp).toMatch(/DENY|frame-ancestors 'none'/);
  });
});
