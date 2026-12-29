// Buscador de clientes por la interfaz: caja busca al cliente por teléfono en Vender, crea y cobra el pedido, y la
// factura se abre con sus datos ya llenos (cédula, nombre, dirección). El pedido queda enlazado al cliente.
import { expect, test } from "@playwright/test";
import { api, ingresar, ok, turnoAbierto } from "./apoyo";

test.beforeAll(turnoAbierto);

test("Vender: buscar cliente por teléfono → pedido enlazado → factura con datos llenos", async ({ page }, info) => {
  const sufijo = String(Date.now()).slice(-7) + String(info.workerIndex % 10);
  const telefono = `09${sufijo.slice(0, 8)}`;
  const nombre = `Cliente Buscador ${sufijo} Demo`;
  const c = await api("caja");
  await ok(c, "post", "/api/clientes", { accion: "cliente", nombre, telefono, tipo_identificacion: "cedula", identificacion: "1710034065", direccion: "Calle Ficticia 9", email: "buscador@demo.alhorno.test" });

  await ingresar(page, "caja");
  await page.goto("/pos");
  await page.getByRole("button", { name: /^Margarita/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Agregar ·/ }).click();
  const verPedido = page.getByRole("button", { name: /^Ver pedido/ });
  if (await verPedido.isVisible()) await verPedido.click();
  const buscador = page.getByRole("combobox", { name: "Cliente" });
  await buscador.fill(telefono.slice(2));
  await page.getByRole("option", { name: new RegExp(nombre) }).click();
  await expect(page.getByText(nombre).first()).toBeVisible();
  await page.getByRole("button", { name: "Crear pedido y enviar a cocina" }).click();

  const ficha = page.getByRole("dialog").filter({ hasText: nombre });
  await expect(ficha).toBeVisible();
  await ficha.getByRole("button", { name: /^Cobrar \$/ }).click();
  await page.getByRole("button", { name: "Registrar cobro" }).click();
  await expect(page.getByText(/Pagado/).first()).toBeVisible();
  await page.getByRole("button", { name: /^Emitir factura/ }).first().click();
  const factura = page.getByRole("dialog", { name: "Emitir factura electrónica" });
  await expect(factura.getByRole("textbox", { name: "Identificación" })).toHaveValue("1710034065");
  await expect(factura.getByRole("textbox", { name: "Nombre o razón social" })).toHaveValue(nombre);
  await expect(factura.getByRole("textbox", { name: "Dirección" })).toHaveValue("Calle Ficticia 9");
  await expect(factura.getByRole("checkbox", { name: /Guardar o actualizar este comprador/ })).toBeChecked();

  const lista = await ok<{ pedidos: { id: string; nombre_cliente: string | null }[] }>(c, "get", "/api/pedidos?vista=activos");
  const p = lista.pedidos.find((x) => x.nombre_cliente === nombre)!;
  const det = await ok<{ pedido: { cliente_id: string | null } }>(c, "get", `/api/pedidos/${p.id}`);
  expect(det.pedido.cliente_id).toBeTruthy();
});
