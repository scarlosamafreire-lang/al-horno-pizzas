// Pérdida y recuperación de conectividad (AHP-003 §5): la pantalla de cocina avisa que está sin conexión y, al volver,
// se pone al día de inmediato con lo que pasó durante el corte (sin esperar al sondeo de respaldo de 15 s) y sin duplicar.
import { expect, test } from "@playwright/test";
import { api, ingresar, itemMargarita, ok, turnoAbierto } from "./apoyo";

test.beforeAll(turnoAbierto);

test("cocina: corte de red → aviso visible → al volver muestra el pedido creado durante el corte, una sola vez", async ({ page, context }) => {
  await ingresar(page, "cocina");
  await page.goto("/cocina");
  await expect(page.getByText("Conectado en vivo")).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText(/Sin conexión: reconectando/)).toBeVisible({ timeout: 15_000 });

  // mientras la cocina está sin red, caja crea un pedido de mostrador (comanda inmediata)
  const caja = await api("caja");
  const r = await ok<{ id: string; numero: number }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: "para_llevar", items: [await itemMargarita(caja)], nombre_cliente: "Corte de red demo" });
  await caja.dispose();
  await page.waitForTimeout(1500);
  await expect(page.getByRole("article", { name: `Comanda ${r.numero}` })).toHaveCount(0); // sin red no puede saberlo

  await context.setOffline(false);
  await expect(page.getByText("Conectado en vivo")).toBeVisible({ timeout: 15_000 });
  // se pone al día al reconectar: bastante antes del sondeo de 15 s
  await expect(page.getByRole("article", { name: `Comanda ${r.numero}` })).toHaveCount(1, { timeout: 5_000 });
});
