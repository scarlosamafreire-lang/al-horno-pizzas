// Valida la plantilla de menú, insumos y recetas y muestra una VISTA PREVIA. No escribe en ninguna base.
//   npx tsx scripts/plantilla-menu.ts docs/plantillas
// Sale con código 1 si hay problemas (lista fila y campo de cada uno).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerCsv, validarPlantilla } from "../src/lib/plantilla-menu";
import { usd } from "../src/lib/etiquetas";

const dir = process.argv[2] ?? "docs/plantillas";
const leer = (n: string) => leerCsv(readFileSync(join(dir, n), "utf8"));
const { problemas, vista } = validarPlantilla({ menu: leer("menu.csv"), insumos: leer("insumos.csv"), recetas: leer("recetas.csv") }, { tamanos: ["P", "M", "F"] });
if (problemas.length) {
  console.log(`✗ ${problemas.length} problema(s). Nada se cargó.`);
  for (const p of problemas) console.log(`  ${p.archivo}.csv fila ${p.fila}${p.campo ? ` · ${p.campo}` : ""}: ${p.mensaje}`);
  process.exit(1);
}
const v = vista!;
console.log(`✓ Plantilla válida · origen: ${v.origen.toUpperCase()}${v.origen === "demo" ? " (datos ficticios: no usar como reales)" : ""}\n`);
console.log("PRODUCTOS"); for (const p of v.productos) console.log(`  ${p.codigo.padEnd(10)} ${p.nombre.padEnd(24)} ${p.precios.map((x) => `${x.tamano} ${usd(x.centavos)}`).join(" · ")}`);
console.log("\nINSUMOS"); for (const i of v.insumos) console.log(`  ${i.codigo.padEnd(10)} ${i.nombre.padEnd(24)} ${i.unidad.padEnd(4)} ${i.costo_centavos_base == null ? "costo pendiente" : "con costo"}`);
console.log("\nRECETAS (quedarán en borrador hasta que la propietaria las apruebe)");
for (const r of v.recetas) { const k = `${r.producto}·${r.tamano}`; const c = v.costo_receta_centavos[k];
  console.log(`  ${k.padEnd(14)} ${r.lineas.map((l) => `${l.insumo} ${l.cantidad}${l.unidad}${l.merma_pct ? ` (+${l.merma_pct}%)` : ""}`).join(", ")} → costo ${c == null ? "INCOMPLETO (falta costo de un insumo)" : usd(c)}`); }
