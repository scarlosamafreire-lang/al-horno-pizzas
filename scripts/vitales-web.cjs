// LCP y CLS en compilación de producción local. Teléfono: Pixel 7 emulado + CPU ×4 + red «Fast 4G» simulada (CDP).
const { chromium, devices } = require("playwright");
const BASE = process.env.BASE || "http://localhost:3200";
const OBS = () => { window.__v = { lcp: 0, cls: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__v.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value; }).observe({ type: "layout-shift", buffered: true }); };
(async () => {
  const b = await chromium.launch(); const out = [];
  // pedido + tracker
  const api = await (await b.newContext()).request;
  const H = { "x-ahp": "1", "content-type": "application/json", origin: BASE };
  await api.post(BASE + "/api/sesion", { headers: H, data: { email: "caja@demo.alhorno.test", clave: "PruebaLocal-2026" } });
  const cat = await (await api.get(BASE + "/api/catalogo", { headers: H })).json();
  const m = cat.productos.find((p) => p.codigo === "PZ-MARG");
  const ped = await (await api.post(BASE + "/api/pedidos", { headers: H, data: { canal: "mostrador", modalidad: "para_llevar", items: [{ producto_id: m.id, tamano_id: m.variantes[0].tamano_id, masa_id: cat.masas[0].id, extras: [], cantidad: 1 }] } })).json();
  const t = await (await api.post(BASE + `/api/pedidos/${ped.id}/accion`, { headers: H, data: { accion: "tracker_nuevo" } })).json();
  const tracker = new URL(t.url).pathname;
  for (const [perfil, opts, lento] of [["escritorio 1440", { viewport: { width: 1440, height: 900 } }, false], ["telefono Pixel7 CPUx4 4G", devices["Pixel 7"], true]]) {
    const cx = await b.newContext(opts); await cx.addInitScript(OBS);
    const p = await cx.newPage();
    await p.goto(BASE + "/ingresar"); await p.fill("#email", "propietaria@demo.alhorno.test"); await p.fill("#clave", "PruebaLocal-2026");
    await p.locator("form button:not([type=button])").click(); await p.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
    await cx.clearCookies().catch(()=>{}); // no: mantener sesión
    for (const ruta of ["/ingresar", "/pos", "/cocina", "/panel", "/caja", tracker]) {
      const pg = await cx.newPage();
      if (lento) { const s = await cx.newCDPSession(pg); await s.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await s.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8 * 1024 / 1000 * 1000, uploadThroughput: 750e3 / 8 }); }
      await pg.goto(BASE + ruta, { waitUntil: "load" }); await pg.waitForTimeout(3000);
      // interacción ficticia no; se lee el valor final
      const v = await pg.evaluate(() => window.__v);
      out.push({ perfil, ruta: ruta.startsWith("/t/") ? "/t/[token]" : ruta, lcp_ms: Math.round(v.lcp), cls: +v.cls.toFixed(4) });
      await pg.close();
    }
    await cx.close();
  }
  console.log(JSON.stringify(out, null, 1)); await b.close();
})();
