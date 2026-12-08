// Recorrido REAL por la interfaz del flujo prioritario (CLAUDE.md, AHP-003 §5), solo con clics y teclado, sin atajos de API
// para avanzar estados: WhatsApp (pedido manual en el POS) → caja verifica la transferencia en la ficha → comanda única →
// cocina (al horno, listo) → despacho entrega al repartidor y confirma con evidencia → Tracker público «Entregado».
// La API solo se usa para LEER y comprobar (estado, comanda única) y para obtener el enlace del Tracker.
import { expect, test } from "@playwright/test";
import { api, ingresar, ok, turnoAbierto } from "./apoyo";

test.beforeAll(turnoAbierto);

test("WhatsApp a domicilio por la interfaz: verificación bancaria → cocina → despacho → Tracker", async ({ page, browser }) => {
  const direccion = `Calle E2E ${Date.now() % 100000} y demo`;
  await ingresar(page, "caja");
  await page.goto("/pos");
  await page.getByRole("button", { name: /^Pepperoni/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Agregar ·/ }).click();
  const verPedido = page.getByRole("button", { name: /^Ver pedido/ });
  if (await verPedido.isVisible()) await verPedido.click(); // tablet/teléfono: la comanda vive en un panel
  await page.getByRole("radio", { name: "WhatsApp (manual)" }).click();
  await page.getByRole("radio", { name: "A domicilio" }).click();
  await page.getByRole("textbox", { name: "Dirección" }).fill(direccion);
  await page.getByRole("textbox", { name: "Referencia" }).fill("Portón verde demo");
  await page.getByRole("button", { name: "Crear pedido por WhatsApp" }).click();

  // la ficha se abre en «esperando pago»: no hay comanda hasta verificar en el banco
  const ficha = page.getByRole("dialog").filter({ hasText: direccion });
  await expect(ficha).toBeVisible();
  const c = await api("caja");
  const numero = Number((await ficha.getByText(/^#\d+$/).first().textContent())!.slice(1));
  const activos = await ok<{ pedidos: { id: string; numero: number; estado: string; total_centavos: string }[] }>(c, "get", "/api/pedidos?vista=activos");
  const p = activos.pedidos.find((x) => x.numero === numero)!;
  expect(p, `pedido #${numero} en la lista`).toBeTruthy();
  expect(p.estado).toBe("pendiente_pago");
  expect((await ok<{ pedido: { direccion_entrega: string } }>(c, "get", `/api/pedidos/${p.id}`)).pedido.direccion_entrega).toBe(direccion);
  let det = await ok<{ impresion: { tipo: string; es_copia: boolean }[] }>(c, "get", `/api/pedidos/${p.id}`);
  expect(det.impresion.filter((t) => t.tipo === "comanda").length, "sin comanda antes de verificar").toBe(0);

  // verificación: el botón queda bloqueado hasta completar datos del BANCO y marcar que se vio el abono
  await ficha.getByRole("button", { name: "Verificar transferencia" }).click();
  const ver = page.getByRole("dialog", { name: "Verificar transferencia" });
  const confirmar = ver.getByRole("button", { name: /^Confirmar pago/ });
  await expect(confirmar).toBeDisabled();
  await ver.getByRole("combobox", { name: "Banco donde se ve el abono" }).selectOption({ index: 1 });
  await ver.getByRole("textbox", { name: "Referencia en el banco" }).fill(`UI${Date.now()}`);
  await ver.getByRole("textbox", { name: "Monto acreditado (USD)" }).fill((Number(p.total_centavos) / 100).toFixed(2).replace(".", ","));
  await expect(confirmar).toBeDisabled();
  await ver.getByRole("checkbox", { name: /Vi el abono acreditado/ }).check();
  await confirmar.click();
  await expect(ver).toBeHidden();
  await expect.poll(async () => (await ok<{ pedido: { estado: string } }>(c, "get", `/api/pedidos/${p.id}`)).pedido.estado).toBe("en_preparacion");
  det = await ok(c, "get", `/api/pedidos/${p.id}`);
  expect(det.impresion.filter((t) => t.tipo === "comanda" && !t.es_copia).length, "comanda única").toBe(1);

  // cocina en su propio dispositivo
  const cx = await browser.newContext({ viewport: page.viewportSize()! });
  const cocina = await cx.newPage();
  await ingresar(cocina, "cocina");
  await cocina.goto("/cocina");
  const comanda = cocina.getByRole("article", { name: `Comanda ${p.numero}` });
  await expect(comanda).toContainText("A domicilio");
  await expect(comanda).toContainText("WhatsApp");
  await comanda.getByRole("button", { name: "Al horno" }).click();
  await expect(comanda.getByText("En horno")).toBeVisible();
  await comanda.getByRole("button", { name: "Listo" }).click();
  await expect(comanda).toHaveCount(0);
  await cx.close();

  // despacho: entregar al repartidor y confirmar con evidencia (sin evidencia no se puede)
  await page.keyboard.press("Escape");
  await page.goto("/despacho");
  const tarjeta = page.getByRole("article", { name: `Pedido ${p.numero}` });
  await tarjeta.getByRole("button", { name: "Despachar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Despachar con repartidor" }).click();
  const des = page.getByRole("dialog", { name: `Despachar #${p.numero}` });
  await des.getByRole("textbox").fill("Repartidor demo UI");
  await des.getByRole("button", { name: "Entregar al repartidor" }).click();
  await expect.poll(async () => (await ok<{ pedido: { estado: string } }>(c, "get", `/api/pedidos/${p.id}`)).pedido.estado).toBe("en_camino");
  await page.keyboard.press("Escape");
  await page.goto("/despacho");
  await tarjeta.getByRole("button", { name: "Confirmar entrega" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar entrega" }).first().click();
  const ent = page.getByRole("dialog", { name: `Confirmar entrega #${p.numero}` });
  await expect(ent.getByRole("button", { name: "Confirmar entrega" })).toBeDisabled();
  await ent.getByRole("textbox").fill("Recibió cliente demo, código 4321");
  await ent.getByRole("button", { name: "Confirmar entrega" }).click();
  await expect.poll(async () => (await ok<{ pedido: { estado: string; cierre: string } }>(c, "get", `/api/pedidos/${p.id}`)).pedido).toMatchObject({ estado: "finalizado", cierre: "entregado_domicilio" });

  // Tracker público: termina en «Entregado», sin la dirección del cliente
  const t = await ok<{ url: string }>(c, "post", `/api/pedidos/${p.id}/accion`, { accion: "tracker_nuevo" });
  const anon = await browser.newContext({ viewport: page.viewportSize()! });
  const pub = await anon.newPage();
  await pub.goto(new URL(t.url).pathname);
  await expect(pub.getByText(/Entregado/).first()).toBeVisible();
  await expect(pub.locator("body")).not.toContainText(direccion);
  await anon.close();
  await c.dispose();
});
