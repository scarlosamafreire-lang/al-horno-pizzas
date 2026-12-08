// Formato de importes y costos (AHP-003 §13): signo correcto, sin «−$0,00», coma decimal es-EC.
import { describe, expect, it } from "vitest";
import { menos, minutos, pct, usd } from "@/lib/etiquetas";
import { costoLegible } from "@/lib/unidades";

describe("formato de importes", () => {
  it("usd muestra negativos con signo menos tipográfico y coma decimal", () => {
    expect(usd(1650)).toBe("$16,50");
    expect(usd(-250)).toBe("−$2,50");
    expect(usd(null)).toBe("—");
  });
  it("menos no antepone signo a un importe cero", () => {
    expect(menos(0)).toBe("$0,00");
    expect(menos("0")).toBe("$0,00");
    expect(menos(1234)).toBe("−$12,34");
    expect(menos(null)).toBe("—");
  });
  it("costoLegible usa la misma coma decimal que el resto de importes", () => {
    expect(costoLegible(0.5, "g")).toBe("$5,00/kg");
    expect(costoLegible(35, "und")).toBe("$0,35 c/u");
    expect(costoLegible(null, "g")).toBe("Sin costo");
  });
  it("porcentajes con coma decimal y minutos legibles", () => {
    expect(pct(72.4)).toBe("72,4 %");
    expect(pct(null)).toBe("—");
    expect(minutos(0)).toBe("menos de 1 min");
    expect(minutos(12.4)).toBe("12 min");
    expect(minutos(null)).toBe("—");
  });
});
