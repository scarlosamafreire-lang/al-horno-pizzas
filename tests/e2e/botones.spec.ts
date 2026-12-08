// Inventario de botones, pestañas y formularios POR ROL, con clic real (AHP-002 §11 / AHP-003 §5).
// Para cada rol × las 19 secciones:
//  - permitido según la matriz del servidor → la página carga; se recorren TODAS las pestañas y se abren los diálogos
//    de acciones no destructivas (alta, edición, registro, filtros) y se cierran sin guardar;
//  - no permitido → redirige a «sin acceso».
// Falla ante cualquier error de JavaScript en la página o respuesta 5xx del servidor. Las acciones que cambian datos
// de forma irreversible (cobrar, cancelar, emitir, anular, revocar…) NO se pulsan aquí: tienen pruebas propias de flujo.
// Resultado: docs/qa-ahp003/inventario-botones.json (lo genera esta prueba).
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { SECCIONES } from "../../src/lib/navegacion";
import { MATRIZ, ROLES } from "../../src/server/seguridad/permisos";
import { CLAVE } from "./apoyo";

const CUENTA: Record<string, string> = { propietaria: "propietaria", administracion: "admin", caja: "caja", cocina: "cocina", despacho: "despacho", consulta: "consulta" };
// verbos de acciones que solo ABREN un formulario o una vista (se cierran sin guardar)
const ABRE = /^(Nuevo|Nueva|Registrar|Agregar insumo|Agregar producto|Ajustar|Editar|Ver|Abrir|Importar|Configurar|Filtrar|Recibir|Crear cupón|Nuevo usuario|Cambiar)/i;
// nunca pulsar en el recorrido genérico
const PELIGRO = /(Cobrar|Cancelar|Anular|Emitir|Eliminar|Borrar|Revocar|Cerrar turno|Desactivar|Rechazar|Confirmar|Enviar|Despachar|Servir|Entregar|Marcar|Al horno|Listo|Reimprimir|Salir|Bloquear|Vaciar|Crear pedido|Verificar|Aceptar|Liquidar|Restaurar)/i;

type Item = { rol: string; ruta: string; permitido: boolean; pestanas: string[]; botones: string[]; enlaces: number; campos: number; dialogos: { boton: string; botones: string[]; campos: number }[] };
const inventario: Item[] = [];

async function nombres(p: Page, sel: "button" | "tab") {
  const loc = p.locator("main").getByRole(sel);
  const n = await loc.count(); const out: string[] = [];
  for (let i = 0; i < n; i++) { const el = loc.nth(i); if (await el.isVisible()) out.push(((await el.getAttribute("aria-label")) || (await el.innerText())).replace(/\s+/g, " ").trim().slice(0, 60)); }
  return out;
}

test.describe.configure({ mode: "serial" });
test.afterAll(() => {
  mkdirSync("docs/qa-ahp003", { recursive: true });
  writeFileSync("docs/qa-ahp003/inventario-botones.json", JSON.stringify(inventario, null, 1));
});

for (const rol of ROLES) test(`inventario con clic: rol ${rol}`, async ({ browser }) => {
  test.setTimeout(600_000);
  const cx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await cx.newPage();
  const errores: string[] = [];
  p.on("pageerror", (e) => errores.push(`${p.url()} JS: ${e.message}`));
  p.on("response", (r) => { if (r.status() >= 500) errores.push(`${r.status()} ${r.url()}`); });
  await p.goto("/ingresar");
  await p.fill("#email", `${CUENTA[rol]}@demo.alhorno.test`); await p.fill("#clave", CLAVE);
  await p.locator("form button:not([type=button])").click();
  await p.waitForURL((u) => !u.pathname.startsWith("/ingresar"));

  for (const s of SECCIONES) {
    const permitido = s.permisos.some((x) => (MATRIZ[rol] as readonly string[]).includes(x));
    await p.goto(s.ruta);
    if (!permitido) {
      await expect(p, `${rol} no debe entrar a ${s.ruta}`).toHaveURL(/\/sin-acceso$/);
      inventario.push({ rol, ruta: s.ruta, permitido, pestanas: [], botones: [], enlaces: 0, campos: 0, dialogos: [] });
      continue;
    }
    await expect(p, `${rol} entra a ${s.ruta}`).toHaveURL(new RegExp(`${s.ruta}$`));
    await p.waitForLoadState("networkidle").catch(() => {});
    const item: Item = { rol, ruta: s.ruta, permitido, pestanas: await nombres(p, "tab"), botones: [], enlaces: await p.locator("main a[href]").count(), campos: await p.locator("main input, main select, main textarea").count(), dialogos: [] };
    const vistas = item.pestanas.length ? item.pestanas : [""];
    for (const pest of vistas) {
      if (pest) { await p.locator("main").getByRole("tab", { name: pest, exact: true }).first().click(); await p.waitForTimeout(300); }
      for (const b of await nombres(p, "button")) if (!item.botones.includes(b)) item.botones.push(b);
      // abrir y cerrar sin guardar los diálogos de acciones no destructivas
      for (const b of (await nombres(p, "button")).filter((x) => ABRE.test(x) && !PELIGRO.test(x))) {
        if (item.dialogos.some((d) => d.boton === b)) continue;
        const boton = p.locator("main").getByRole("button", { name: b, exact: true }).first();
        if (!(await boton.isEnabled().catch(() => false))) continue;
        await boton.click();
        const d = p.getByRole("dialog").last();
        if (await d.isVisible({ timeout: 1500 }).catch(() => false)) {
          const bs: string[] = []; const loc = d.getByRole("button"); const n = await loc.count();
          for (let i = 0; i < n; i++) bs.push(((await loc.nth(i).getAttribute("aria-label")) || (await loc.nth(i).innerText())).replace(/\s+/g, " ").trim().slice(0, 50));
          item.dialogos.push({ boton: b, botones: bs, campos: await d.locator("input, select, textarea").count() });
          await p.keyboard.press("Escape");
          await expect(d, `el diálogo de «${b}» se cierra con Escape`).toBeHidden();
        }
      }
    }
    // consistencia tras recargar: la sección vuelve a cargar sin error
    await p.reload(); await p.waitForLoadState("networkidle").catch(() => {});
    await expect(p).toHaveURL(new RegExp(`${s.ruta}$`));
    inventario.push(item);
  }
  await cx.close();
  expect(errores, `errores de página o del servidor para ${rol}`).toEqual([]);
});
