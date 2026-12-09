// AHP-004 en el navegador: aviso de modificación en el KDS, exportación de reportes y carga de datos con vista previa.
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { api, CLAVE, ingresar, ok, turnoAbierto } from "./apoyo";

test.beforeAll(turnoAbierto);

type Cat = { productos: { id: string; codigo: string; usa_masa: boolean; variantes: { tamano_id: string | null }[] }[]; masas: { id: string }[] };

test("modificación en cocina: aviso, «Listo» bloqueado hasta «Enterado»", async ({ page }) => {
  const caja = await api("caja"), cocinaApi = await api("cocina");
  const cat = await ok<Cat>(caja, "get", "/api/catalogo");
  const linea = (cod: string) => { const p = cat.productos.find((x) => x.codigo === cod)!; return { producto_id: p.id, tamano_id: p.variantes[Math.min(1, p.variantes.length - 1)].tamano_id, masa_id: p.usa_masa ? cat.masas[0].id : null, extras: [], cantidad: 1 }; };
  const { id } = await ok<{ id: string }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: "para_llevar", items: [linea("PZ-MARG")] });
  const det = await ok<{ pedido: { numero: number; total_centavos: string; version: number }; items: { id: string; producto_id: string; tamano_id: string | null; masa_id: string | null; cantidad: number }[] }>(caja, "get", `/api/pedidos/${id}`);
  await ok(caja, "post", `/api/pedidos/${id}/accion`, { accion: "cobrar", metodo: "efectivo", monto_centavos: Number(det.pedido.total_centavos), recibido_centavos: 5000, clave_idempotencia: randomUUID() });
  await ok(cocinaApi, "post", `/api/pedidos/${id}/accion`, { accion: "en_horno" });
  const v = await ok<{ pedido: { version: number } }>(caja, "get", `/api/pedidos/${id}`);
  await ok(caja, "post", `/api/pedidos/${id}/accion`, { accion: "editar", version: v.pedido.version, motivo: "Cliente agrega bebida (E2E)",
    items: [...det.items.map((i) => ({ item_id: i.id, producto_id: i.producto_id, tamano_id: i.tamano_id, masa_id: i.masa_id, extras: [], cantidad: i.cantidad })), linea("BB-GAS500")] });

  await ingresar(page, "cocina");
  await page.goto("/cocina");
  const comanda = page.getByRole("article", { name: `Comanda ${det.pedido.numero}` });
  await expect(comanda.getByRole("alert")).toContainText(/Pedido modificado/i);
  await expect(comanda.getByRole("alert")).toContainText("Gaseosa");
  await expect(comanda.getByRole("button", { name: "Listo" })).toBeDisabled();
  await comanda.getByRole("button", { name: "Enterado" }).click();
  await expect(comanda.getByRole("alert")).toHaveCount(0);
  await expect(comanda.getByRole("button", { name: "Listo" })).toBeEnabled();
  for (const c of [caja, cocinaApi]) await c.dispose();
});

test("reportes: consulta ve ventas por canal y descarga Excel y PDF", async ({ page }, info) => {
  test.skip(info.project.name !== "escritorio", "La descarga se prueba una vez; el diseño adaptable lo cubre calidad.spec.");
  await ingresar(page, "consulta");
  await page.goto("/reportes");
  await page.getByRole("navigation", { name: "Catálogo de reportes" }).getByRole("button", { name: /Ventas por canal/ }).click();
  await expect(page.getByRole("region", { name: /Tabla: Ventas por canal/ }).or(page.getByText("Sin datos para estos filtros"))).toBeVisible();
  for (const [texto, ext] of [["Excel", ".xlsx"], ["PDF", ".pdf"]] as const) {
    const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: texto, exact: true }).click()]);
    expect(descarga.suggestedFilename()).toMatch(new RegExp(`\\${ext}$`));
  }
});

test("carga de datos: vista previa con errores, luego carga confirmada con contraseña", async ({ page }, info) => {
  const cod = `E2E-${info.project.name.slice(0, 3).toUpperCase()}-${Date.now() % 100000}`;
  await ingresar(page, "propietaria");
  await page.goto("/datos");
  await page.getByRole("radio", { name: /Proveedores/ }).click();
  const csv = (filas: string) => ({ name: "proveedores.csv", mimeType: "text/csv", buffer: Buffer.from(`origen;nombre;ruc;contacto;telefono;email\n${filas}`) });
  await page.setInputFiles("input[type=file]", csv(`demo;Proveedor ${cod};123;;;\n`));
  await expect(page.getByText("El RUC tiene 13 dígitos.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar carga" })).toBeDisabled();
  await page.setInputFiles("input[type=file]", csv(`demo;Proveedor ${cod};;Ventas;;ventas@${cod.toLowerCase()}.demo.test\n`));
  await expect(page.getByText("1 se crean")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar carga" }).click();
  const clave = page.locator("input[autocomplete=current-password]");
  // la confirmación de carga pide la contraseña (reautenticación): el diálogo debe aparecer
  await clave.waitFor();
  await clave.fill(CLAVE);
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText(/Carga guardada\. 1 proveedores nuevos/)).toBeVisible();
});
