// Plantilla de menú (AHP-003 §5): valida, rechaza con fila y campo, no mezcla demo con datos reales, no inventa costos.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { aCentavos, leerCsv, validarPlantilla, type Plantilla } from "@/lib/plantilla-menu";

const base = (): Plantilla => ({
  menu: leerCsv(readFileSync("docs/plantillas/menu.csv", "utf8")),
  insumos: leerCsv(readFileSync("docs/plantillas/insumos.csv", "utf8")),
  recetas: leerCsv(readFileSync("docs/plantillas/recetas.csv", "utf8")),
});
const T = { tamanos: ["P", "M", "F"] };

describe("plantilla de menú", () => {
  it("la plantilla de demostración es válida y arma la vista previa", () => {
    const { problemas, vista } = validarPlantilla(base(), T);
    expect(problemas).toEqual([]);
    expect(vista!.origen).toBe("demo");
    expect(vista!.productos.find((p) => p.codigo === "PZ-MARG")!.precios).toEqual([{ tamano: "P", centavos: 650 }, { tamano: "M", centavos: 1050 }, { tamano: "F", centavos: 1450 }]);
  });
  it("costo de receta: con todos los costos se calcula con merma; si falta uno es null (incompleto), no cero", () => {
    const { vista } = validarPlantilla(base(), T);
    // PEPP·P = 90 g mozz/0.98 × 0.84¢ + 70 g salsa × 0.31¢ + 45 g pepp × 1.4¢
    expect(vista!.costo_receta_centavos["PZ-PEPP·P"]).toBe(Math.round((90 / 0.98) * 0.84 + 70 * 0.31 + 45 * 1.4));
    expect(vista!.costo_receta_centavos["PZ-MARG·P"]).toBeNull(); // la albahaca no tiene costo
    expect(vista!.costo_receta_centavos["BE-AGUA·ÚNICO"]).toBe(45);
  });
  it("seis entradas inválidas se rechazan con archivo, fila y campo", () => {
    const p = base();
    p.menu[0].precio_usd = "6,505";           // 3 decimales
    p.menu[1].tamano = "XL";                  // tamaño inexistente
    p.menu[2].codigo = "pz marg";             // código inválido
    p.insumos[0].unidad = "kg";               // unidad no base
    p.recetas[0].cantidad = "0";              // cantidad cero
    p.recetas[1].insumo_codigo = "NOEXISTE";  // referencia rota
    const { problemas, vista } = validarPlantilla(p, T);
    expect(vista).toBeNull();
    expect(problemas.map((x) => `${x.archivo}:${x.fila}:${x.campo}`)).toEqual(expect.arrayContaining([
      "menu:2:precio_usd", "menu:3:tamano", "menu:4:codigo", "insumos:2:unidad", "recetas:2:cantidad", "recetas:3:insumo_codigo"]));
  });
  it("no mezcla datos de demostración con datos de la propietaria", () => {
    const p = base(); p.menu[0].origen = "propietaria";
    expect(validarPlantilla(p, T).problemas.some((x) => x.campo === "origen")).toBe(true);
  });
  it("detecta tamaños repetidos y columnas faltantes", () => {
    const p = base(); p.menu[1].tamano = "P";
    expect(validarPlantilla(p, T).problemas.some((x) => x.mensaje.includes("repite el tamaño"))).toBe(true);
    const q = base(); q.insumos = q.insumos.map(({ costo_usd: _c, ...r }) => r);
    expect(validarPlantilla(q, T).problemas[0].mensaje).toContain("costo_usd");
  });
  it("importes: coma o punto, hasta dos decimales", () => {
    expect(aCentavos("8,50")).toBe(850); expect(aCentavos("$8.5")).toBe(850); expect(aCentavos("8,505")).toBeNull(); expect(aCentavos("-1")).toBeNull();
  });
});
