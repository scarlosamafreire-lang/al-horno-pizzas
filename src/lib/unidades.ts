// Costos guardados en centavos por unidad base (g, ml, und); se muestran por kg, litro o unidad.
export const costoLegible = (centavosPorBase: number | string | null | undefined, unidad: string) => {
  if (centavosPorBase == null || centavosPorBase === "") return "Sin costo";
  const c = Number(centavosPorBase);
  const f = (v: number) => `$${v.toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (unidad === "und") return `${f(c / 100)} c/u`;
  return `${f((c * 1000) / 100)}/${unidad === "g" ? "kg" : "l"}`;
};
/** Convierte dólares por kg/l/unidad a centavos por unidad base. */
export const aCentavosBase = (dolares: number, unidad: string) => (unidad === "und" ? dolares * 100 : (dolares * 100) / 1000);
