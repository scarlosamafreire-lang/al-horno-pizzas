// Costos guardados en centavos por unidad base (g, ml, und); se muestran por kg, litro o unidad.
export const costoLegible = (centavosPorBase: number | string | null | undefined, unidad: string) => {
  if (centavosPorBase == null || centavosPorBase === "") return "Sin costo";
  const c = Number(centavosPorBase);
  if (unidad === "und") return `$${(c / 100).toFixed(2)} c/u`;
  return `$${((c * 1000) / 100).toFixed(2)}/${unidad === "g" ? "kg" : "l"}`;
};
/** Convierte dólares por kg/l/unidad a centavos por unidad base. */
export const aCentavosBase = (dolares: number, unidad: string) => (unidad === "und" ? dolares * 100 : (dolares * 100) / 1000);
