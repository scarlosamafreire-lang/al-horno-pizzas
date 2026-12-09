// AHP-004 §6: reporte tabular en PDF con el mismo escritor del RIDE (Helvetica estándar, sin archivos incrustados).
// Cada página lleva la banda «DEMOSTRACIÓN · DATOS FICTICIOS» cuando el ambiente no es de producción, el título, los
// filtros, la fecha de generación y el usuario responsable, y la numeración «página n de m».
import { Page, writePdf, anchoTexto } from "@/lib/sri/ride.js";

type PaginaPdf = { text: (x: number, y: number, s: string, o?: { size?: number; bold?: boolean; right?: boolean; max?: number }) => void; rect: (x: number, y: number, w: number, h: number, o?: { fill?: boolean; gray?: number }) => void; line: (a: number, b: number, c: number, d: number) => void; ops: string[] };

export type DocumentoReporte = {
  titulo: string; filtros: string; generado: string; usuario: string; demostracion: boolean;
  columnas: { titulo: string; numerica?: boolean }[]; filas: (string | number | null)[][]; notas?: string[];
};

const ANCHO = 595, ALTO = 842, MARGEN = 32;

export function reportePdf(d: DocumentoReporte): Uint8Array {
  const util = ANCHO - 2 * MARGEN;
  const tam = d.columnas.length > 8 ? 6.5 : d.columnas.length > 6 ? 7 : 8;
  const texto = (v: unknown) => (v == null ? "—" : String(v));
  // anchos proporcionales al contenido (con tope), escalados al ancho útil
  const medidas = d.columnas.map((c, i) => Math.min(160, Math.max(anchoTexto(c.titulo, tam, true), ...d.filas.slice(0, 200).map((f) => anchoTexto(texto(f[i]), tam, false)))) + 8);
  const escala = util / medidas.reduce((a, b) => a + b, 0);
  const anchos = medidas.map((m) => m * escala);
  const paginas: PaginaPdf[] = [];
  let p: PaginaPdf = null as unknown as PaginaPdf, y = 0;
  const cabecera = () => {
    p = new Page() as PaginaPdf; paginas.push(p);
    y = ALTO - MARGEN;
    if (d.demostracion) { p.rect(MARGEN, y - 14, util, 16, { fill: true, gray: 0.88 }); p.text(ANCHO / 2 - 120, y - 10, "DEMOSTRACIÓN · DATOS FICTICIOS · SIN VALIDEZ CONTABLE NI TRIBUTARIA", { size: 7, bold: true }); y -= 24; }
    p.text(MARGEN, y - 12, d.titulo, { size: 13, bold: true, max: util }); y -= 26;
    p.text(MARGEN, y, `Filtros: ${d.filtros}`, { size: 7.5, max: util }); y -= 11;
    p.text(MARGEN, y, `Generado: ${d.generado} · Responsable: ${d.usuario}`, { size: 7.5, max: util }); y -= 16;
    let x = MARGEN;
    p.rect(MARGEN, y - 4, util, 14, { fill: true, gray: 0.92 });
    d.columnas.forEach((c, i) => { p.text(c.numerica ? x + anchos[i] - 3 : x + 3, y, c.titulo, { size: tam, bold: true, right: c.numerica, max: anchos[i] - 6 }); x += anchos[i]; });
    y -= 15;
  };
  cabecera();
  for (const f of d.filas) {
    if (y < MARGEN + 30) cabecera();
    let x = MARGEN;
    d.columnas.forEach((c, i) => { p.text(c.numerica ? x + anchos[i] - 3 : x + 3, y, texto(f[i]), { size: tam, right: c.numerica, max: anchos[i] - 6 }); x += anchos[i]; });
    p.line(MARGEN, y - 3.5, MARGEN + util, y - 3.5);
    y -= tam + 5;
  }
  if (!d.filas.length) { p.text(MARGEN, y, "Sin datos para los filtros elegidos.", { size: 9 }); y -= 14; }
  for (const n of d.notas ?? []) { if (y < MARGEN + 20) cabecera(); y -= 4; p.text(MARGEN, y, n, { size: 7.5, max: util }); y -= 10; }
  paginas.forEach((pg, i) => pg.text(ANCHO - MARGEN, MARGEN - 14, `Página ${i + 1} de ${paginas.length} · Al Horno Pizzas`, { size: 7, right: true }));
  return writePdf(paginas, { title: d.titulo });
}
