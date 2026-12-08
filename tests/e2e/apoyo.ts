import { expect, request, type APIRequestContext, type Page } from "@playwright/test";

export const CLAVE = "PruebaLocal-2026";
export const BASE = process.env.AHP_URL ?? "http://localhost:3000";
export const H = { "x-ahp": "1", "content-type": "application/json" };

/** Sesión de API para un rol (cookie httpOnly en el contexto de petición). */
export async function api(cuenta: string): Promise<APIRequestContext> {
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await c.post("/api/sesion", { headers: H, data: { email: `${cuenta}@demo.alhorno.test`, clave: CLAVE } });
  expect(r.status(), `ingreso de ${cuenta}`).toBe(200);
  return c;
}

export async function ok<T = Record<string, unknown>>(c: APIRequestContext, metodo: "get" | "post", url: string, data?: unknown): Promise<T> {
  const r = metodo === "get" ? await c.get(url, { headers: H }) : await c.post(url, { headers: H, data });
  const cuerpo = await r.json().catch(() => ({}));
  expect(r.ok(), `${metodo.toUpperCase()} ${url} → ${r.status()} ${JSON.stringify(cuerpo)}`).toBe(true);
  return cuerpo as T;
}

export async function falla(c: APIRequestContext, url: string, data: unknown, estado: number) {
  const r = await c.post(url, { headers: H, data });
  expect(r.status(), `${url} ${JSON.stringify(data)}`).toBe(estado);
  return r.json().catch(() => ({}));
}

export async function ingresar(page: Page, cuenta: string) {
  await page.goto("/ingresar");
  await page.fill("#email", `${cuenta}@demo.alhorno.test`);
  await page.fill("#clave", CLAVE);
  await page.locator("form button:not([type=button])").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
}

export async function turnoAbierto() {
  const c = await api("caja");
  const d = await ok<{ turno: unknown }>(c, "get", "/api/caja");
  if (!d.turno) await ok(c, "post", "/api/caja", { accion: "abrir", fondo_centavos: 2000 });
  await c.dispose();
}

export type Catalogo = { productos: { id: string; codigo: string; usa_masa: boolean; variantes: { tamano_id: string | null; disponibles: number }[] }[]; masas: { id: string }[] };
export async function itemMargarita(c: APIRequestContext) {
  const cat = await ok<Catalogo>(c, "get", "/api/catalogo");
  const m = cat.productos.find((p) => p.codigo === "PZ-MARG")!;
  return { producto_id: m.id, tamano_id: m.variantes[0].tamano_id, masa_id: cat.masas[0].id, extras: [], cantidad: 1 };
}
