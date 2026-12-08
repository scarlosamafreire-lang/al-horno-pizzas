// Pruebas de navegador contra el servidor local (base de desarrollo con semilla ficticia; npm run db:reset la deja limpia).
// Dispositivos EMULADOS: escritorio, tablet y teléfono. No sustituyen la prueba en los equipos físicos del local.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/e2e.json" }]],
  use: { baseURL: process.env.AHP_URL ?? "http://localhost:3000", trace: "off", screenshot: "only-on-failure" },
  webServer: { command: "npm run dev", url: "http://localhost:3000/ingresar", reuseExistingServer: true, timeout: 180_000 },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } } },
    { name: "tablet", use: { ...devices["iPad (gen 7)"], browserName: "chromium" }, testMatch: /circuito-ui/ },
    { name: "telefono", use: { ...devices["Pixel 7"] }, testMatch: /circuito-ui/ },
  ],
});
