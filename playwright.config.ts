// Pruebas de navegador contra un servidor PROPIO de pruebas (puerto 3100, compilación .next-e2e) conectado a la base
// desechable al_horno_e2e, que tests/e2e/preparar.ts reinicia con semilla ficticia. No toca la base de desarrollo.
// Dispositivos EMULADOS: escritorio, tablet y teléfono. No sustituyen la prueba en los equipos físicos del local.
import { defineConfig, devices } from "@playwright/test";
import "./scripts/cargar-entorno";

const PUERTO = 3100;
const URL_E2E = `http://localhost:${PUERTO}`;
process.env.AHP_URL ??= URL_E2E;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  globalSetup: "./tests/e2e/preparar.ts",
  reporter: [["list"], ["json", { outputFile: "test-results/e2e.json" }]],
  use: { baseURL: process.env.AHP_URL, trace: "off", screenshot: "only-on-failure" },
  webServer: {
    command: `npx next dev -p ${PUERTO}`, url: `${URL_E2E}/ingresar`, reuseExistingServer: false, timeout: 240_000,
    env: { AHP_AMBIENTE: "e2e", AHP_DIST_DIR: ".next-e2e", AHP_ACCESOS_DEMO: "no", AHP_SSE_REVALIDAR_SEG: "2",
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "", DATABASE_URL_MIGRACION: "", TEST_DATABASE_URL: "", TEST_DATABASE_URL_MIGRACION: "" },
  },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } } },
    { name: "tablet", use: { ...devices["iPad (gen 7)"], browserName: "chromium" }, testMatch: /(circuito|whatsapp)-ui/ },
    { name: "telefono", use: { ...devices["Pixel 7"] }, testMatch: /(circuito|whatsapp)-ui/ },
  ],
});
