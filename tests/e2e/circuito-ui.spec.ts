// Recorrido real por la interfaz (botones, diálogos y pantallas) en escritorio, tablet y teléfono emulados:
// caja vende para servir en mesa → cobra → cocina pasa a horno y listo → caja sirve → Tracker público termina en "Servido en mesa".
import { expect, test } from "@playwright/test";
import { api, ingresar, ok, turnoAbierto } from "./apoyo";

test.beforeAll(turnoAbierto);

test("venta en mostrador para servir: POS → cobro → cocina → servir → Tracker", async ({ page, browser }, info) => {
  const mesa = `E2E-${info.project.name.slice(0, 3)}-${Date.now() % 10000}`;
  await ingresar(page, "caja");
  await page.goto("/pos");
  await page.getByRole("button", { name: /^Margarita/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Agregar ·/ }).click();
  const verPedido = page.getByRole("button", { name: /^Ver pedido/ });
  if (await verPedido.isVisible()) await verPedido.click();
  await page.getByRole("radio", { name: "Para servir" }).click();
  await page.getByRole("textbox", { name: "Mesa" }).fill(mesa);
  await page.getByRole("button", { name: "Crear pedido y enviar a cocina" }).click();

  // la ficha del pedido se abre con el cobro pendiente
  const ficha = page.getByRole("dialog").filter({ hasText: mesa });
  await expect(ficha).toBeVisible();
  await ficha.getByRole("button", { name: /^Cobrar \$/ }).click();
  await page.getByRole("button", { name: "Registrar cobro" }).click();
  await expect(page.getByText(/Pagado/).first()).toBeVisible();

  const c = await api("caja");
  const lista = await ok<{ pedidos: { id: string; numero: number; mesa: string; estado: string; estado_pago: string }[] }>(c, "get", "/api/pedidos?vista=activos");
  const p = lista.pedidos.find((x) => x.mesa === mesa)!;
  expect(p).toMatchObject({ estado: "en_preparacion", estado_pago: "pagado" });

  // cocina en su propio dispositivo/sesión
  const ctxCocina = await browser.newContext({ viewport: page.viewportSize()! });
  const cocina = await ctxCocina.newPage();
  await ingresar(cocina, "cocina");
  await cocina.goto("/cocina");
  const comanda = cocina.getByRole("article", { name: `Comanda ${p.numero}` });
  await expect(comanda).toContainText("Para servir");
  await comanda.getByRole("button", { name: "Al horno" }).click();
  await expect(comanda.getByText("En horno")).toBeVisible();
  await comanda.getByRole("button", { name: "Listo" }).click();
  await expect(comanda).toHaveCount(0);
  await ctxCocina.close();

  // caja entrega desde Despacho
  await page.keyboard.press("Escape");
  await page.goto("/despacho");
  const tarjeta = page.getByRole("article", { name: `Pedido ${p.numero}` });
  await tarjeta.getByRole("button", { name: "Servir en mesa" }).click();
  await expect(tarjeta).toHaveCount(0);

  const det = await ok<{ pedido: { estado: string; cierre: string } }>(c, "get", `/api/pedidos/${p.id}`);
  expect(det.pedido).toMatchObject({ estado: "finalizado", cierre: "servido" });

  // Tracker público: sin sesión, sin datos personales
  const t = await ok<{ url: string }>(c, "post", `/api/pedidos/${p.id}/accion`, { accion: "tracker_nuevo" });
  const anon = await browser.newContext({ viewport: page.viewportSize()! });
  const pub = await anon.newPage();
  await pub.goto(new URL(t.url).pathname);
  await expect(pub.getByText("Servido en mesa").first()).toBeVisible();
  await expect(pub.getByText(`#${p.numero}`).first()).toBeVisible();
  await anon.close();
  await c.dispose();
});
