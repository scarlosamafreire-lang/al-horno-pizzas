// AHP-004 §8: escribe las plantillas de carga (Excel y CSV) en docs/plantillas/carga, tal como las descarga /datos.
// Se generan en modo demostración (con una fila de ejemplo ficticia y origen «demo»).  npx tsx scripts/plantillas.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { TIPOS, plantillaCsv, plantillaXlsx } from "@/server/importacion";

const DIR = "docs/plantillas/carga";
mkdirSync(DIR, { recursive: true });
for (const t of TIPOS) {
  writeFileSync(`${DIR}/plantilla-${t}.xlsx`, plantillaXlsx(t));
  writeFileSync(`${DIR}/plantilla-${t}.csv`, plantillaCsv(t));
}
console.log(`${TIPOS.length * 2} plantillas en ${DIR}`);
