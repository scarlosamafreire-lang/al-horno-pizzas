// Calidad visual automática (AHP-003 §13): WCAG 2.1 A/AA con axe-core y ausencia de desbordamiento horizontal
// en las 21 secciones del backoffice, el ingreso y el Tracker público, en los cinco tamaños de la directiva.
// Corre solo en el proyecto «escritorio» (tablet y teléfono solo ejecutan circuito-ui); los tamaños se fijan aquí.
// Es una comprobación AUTOMÁTICA: no sustituye la revisión humana ni la prueba con lector de pantalla.
import { writeFileSync, mkdirSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { api, ingresar, itemMargarita, ok } from "./apoyo";

const TAMANOS = [
  { n: "1600x900", width: 1600, height: 900 }, { n: "1440x900", width: 1440, height: 900 },
  { n: "1024x768", width: 1024, height: 768 }, { n: "768x1024", width: 768, height: 1024 },
  { n: "390x844", width: 390, height: 844 }, { n: "360x800", width: 360, height: 800 },
];
const SECCIONES = ["panel", "pos", "caja", "pedidos", "cocina", "despacho", "tracker", "canales", "impresion", "menu", "recetas",
  "inventario", "compras", "finanzas", "reportes", "facturacion", "clientes", "usuarios", "auditoria", "datos", "configuracion"];

type Hallazgo = { ruta: string; tamano: string; axe: { id: string; impacto: string | null; nodos: number; ayuda: string }[]; desborde: number };
const informe: Hallazgo[] = [];

async function revisar(page: Page, ruta: string, tamano: string) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  // desborde: el documento no debe ser más ancho que la ventana (las tablas con scroll propio sí se permiten)
  const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  informe.push({ ruta, tamano, desborde, axe: r.violations.map((v) => ({ id: v.id, impacto: v.impact ?? null, nodos: v.nodes.length, ayuda: v.help })) });
}

test.describe.configure({ mode: "serial" });
test.describe("calidad visual y accesibilidad (automática)", () => {

  test.afterAll(() => {
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/calidad.json", JSON.stringify(informe, null, 2));
  });

  test("ingreso y Tracker público", async ({ page }) => {
    const caja = await api("caja");
    const item = await itemMargarita(caja);
    const p = await ok<{ id: string }>(caja, "post", "/api/pedidos", { canal: "mostrador", modalidad: "domicilio", items: [item], nombre_cliente: "Cliente Demo", direccion_entrega: "Calle Demo 1" });
    const t = await ok<{ url: string }>(caja, "post", `/api/pedidos/${p.id}/accion`, { accion: "tracker_nuevo" });
    const ruta = new URL(t.url).pathname;
    await caja.dispose();
    for (const s of TAMANOS) {
      await page.setViewportSize(s);
      await page.goto("/ingresar"); await revisar(page, "/ingresar", s.n);
      await page.goto(ruta); await revisar(page, "/t/[token]", s.n);
    }
  });

  test("21 secciones del backoffice en seis tamaños", async ({ page }) => {
    test.setTimeout(900_000);
    await ingresar(page, "propietaria");
    for (const s of TAMANOS) {
      await page.setViewportSize(s);
      for (const r of SECCIONES) { await page.goto(`/${r}`); await revisar(page, `/${r}`, s.n); }
    }
  });

  test("solo teclado: ingresar y armar una comanda en el POS con foco visible", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/ingresar");
    await page.locator("#email").focus();
    await page.keyboard.type("caja@demo.alhorno.test");
    await page.keyboard.press("Tab");
    await expect(page.locator("#clave")).toBeFocused();
    await page.keyboard.type("PruebaLocal-2026");
    await page.keyboard.press("Enter");
    await page.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
    await page.goto("/pos");
    const margarita = page.getByRole("button", { name: /^Margarita/ });
    await margarita.focus();
    // el foco se ve: contorno real (no «outline: none»)
    const contorno = await margarita.evaluate((e) => getComputedStyle(e).outlineStyle);
    expect(contorno).not.toBe("none");
    await page.keyboard.press("Enter");
    const dialogo = page.getByRole("dialog");
    await expect(dialogo).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    await expect(margarita, "el foco vuelve al producto al cerrar").toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialogo, "Enter vuelve a abrir el configurador").toBeVisible();
    await dialogo.getByRole("button", { name: /^Agregar/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("complementary", { name: "Pedido en curso" })).toContainText("Margarita");
  });

  test("resultado: sin infracciones graves ni críticas y sin desborde horizontal", () => {
    const graves = informe.flatMap((h) => h.axe.filter((v) => v.impacto === "serious" || v.impacto === "critical").map((v) => `${h.ruta} @${h.tamano}: ${v.id} (${v.nodos}) ${v.ayuda}`));
    const desbordes = informe.filter((h) => h.desborde > 0).map((h) => `${h.ruta} @${h.tamano}: +${h.desborde}px`);
    expect(informe.length, "pantallas revisadas").toBeGreaterThan(100);
    expect(graves, "infracciones WCAG graves/críticas").toEqual([]);
    expect(desbordes, "desborde horizontal").toEqual([]);
  });
});
