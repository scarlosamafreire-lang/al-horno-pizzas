import { defineConfig } from "vitest/config";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// Las pruebas usan SIEMPRE la base de pruebas (TEST_DATABASE_URL), nunca la de desarrollo.
const env: Record<string, string> = {};
if (existsSync(".env.local")) for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2]; }
const test = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL;
const testMig = process.env.TEST_DATABASE_URL_MIGRACION ?? env.TEST_DATABASE_URL_MIGRACION;

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/support/server-only.ts") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/int/**/*.test.ts"],
    env: { ...env, AHP_AMBIENTE: "test", DATABASE_URL: test ?? "", DATABASE_URL_MIGRACION: testMig ?? "", E2E_DATABASE_URL: "", E2E_DATABASE_URL_MIGRACION: "", SRI_TRANSMISION_HABILITADA: "no", SRI_PRODUCCION_HABILITADA: "no", SRI_P12_B64: "", SRI_P12_PASSWORD: "" },
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
