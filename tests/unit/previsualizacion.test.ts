import { describe, expect, it } from "vitest";
import { motivosParaNoArrancar } from "../../scripts/arrancar-previsualizacion";
import robots from "../../src/app/robots";

const BIEN = {
  AHP_AMBIENTE: "demo",
  DATABASE_URL_MIGRACION: "postgres://dueno:x@db.interno:5432/al_horno_previa",
  AHP_CLAVE_DEMO: "una-clave-propia-de-revision-2026",
  AHP_SECRETO_SESION: "s".repeat(44),
  AHP_CLAVE_ROL_APP: "r".repeat(44),
  WHATSAPP_HABILITADO: "no", PEDIDOSYA_HABILITADO: "no", UBEREATS_HABILITADO: "no",
  SRI_TRANSMISION_HABILITADA: "no", SRI_PRODUCCION_HABILITADA: "no",
};

describe("arranque de la previsualización privada (AHP-003.1)", () => {
  it("con la configuración del blueprint puede arrancar", () => {
    expect(motivosParaNoArrancar(BIEN)).toEqual([]);
  });
  it("sin ambiente «demo» (ausente, local o producción) no arranca", () => {
    for (const a of [undefined, "local", "produccion", "prod-test"]) expect(motivosParaNoArrancar({ ...BIEN, AHP_AMBIENTE: a }).join()).toMatch(/AHP_AMBIENTE/);
  });
  it("cualquier integración real habilitada lo bloquea", () => {
    for (const k of ["WHATSAPP_HABILITADO", "PEDIDOSYA_HABILITADO", "UBEREATS_HABILITADO", "SRI_TRANSMISION_HABILITADA", "SRI_PRODUCCION_HABILITADA"])
      expect(motivosParaNoArrancar({ ...BIEN, [k]: "si" }).join(), k).toMatch(k);
  });
  it("la contraseña del manual, una corta o un secreto de sesión débil no se admiten", () => {
    expect(motivosParaNoArrancar({ ...BIEN, AHP_CLAVE_DEMO: "PruebaLocal-2026" })).toHaveLength(1);
    expect(motivosParaNoArrancar({ ...BIEN, AHP_CLAVE_DEMO: "corta" })).toHaveLength(1);
    expect(motivosParaNoArrancar({ ...BIEN, AHP_SECRETO_SESION: "corto" })).toHaveLength(1);
  });
  it("no admite accesos de demostración visibles ni marca de producción", () => {
    expect(motivosParaNoArrancar({ ...BIEN, AHP_ACCESOS_DEMO: "si" })).toHaveLength(1);
    expect(motivosParaNoArrancar({ ...BIEN, AHP_PRODUCCION: "si" })).toHaveLength(1);
  });
  it("robots.txt prohíbe rastrear todo el sitio", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
});
