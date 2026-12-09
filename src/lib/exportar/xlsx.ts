// AHP-004 §6: libro Excel (.xlsx) mínimo escrito a mano, sin dependencias: ZIP (deflate de Node) con un libro de una o
// varias hojas, celdas de texto en línea y números reales (no texto), una fila de encabezado en negrita y anchos de
// columna. Las celdas de texto que empiezan por = + - @ se guardan como texto en línea: Excel no las evalúa como
// fórmula (el formato inlineStr nunca es fórmula), por lo que no hay inyección de fórmulas.
import { crc32, deflateRawSync } from "node:zlib";

export type Celda = string | number | null | undefined;
/** validaciones: listas desplegables por columna (índice desde 0) para las filas de datos de una plantilla. */
export type Hoja = { nombre: string; encabezado?: string[][]; columnas: string[]; filas: Celda[][]; pie?: string[]; validaciones?: { columna: number; lista: string[]; filas?: number }[]; anchoFijo?: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const col = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

function hojaXml(h: Hoja) {
  const filas: string[] = [];
  let r = 0;
  const fila = (celdas: Celda[], estilo = 0) => {
    r++;
    filas.push(`<row r="${r}">${celdas.map((c, i) => {
      const ref = `${col(i)}${r}`, s = estilo ? ` s="${estilo}"` : "";
      if (c == null || c === "") return "";
      if (typeof c === "number" && Number.isFinite(c)) return `<c r="${ref}"${s}><v>${c}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(String(c))}</t></is></c>`;
    }).join("")}</row>`);
  };
  for (const e of h.encabezado ?? []) fila(e, 2);
  if (h.encabezado?.length) r++; // fila en blanco
  fila(h.columnas, 1);
  const filaCols = r;
  for (const f of h.filas) fila(f);
  if (h.pie?.length) { r++; for (const p of h.pie) fila([p], 2); }
  const anchos = h.columnas.map((c, i) => h.anchoFijo ?? Math.min(60, Math.max(10, c.length + 2, ...h.filas.slice(0, 300).map((f) => String(f[i] ?? "").length + 2))));
  const dv = (h.validaciones ?? []).filter((v) => v.lista.length && v.lista.join(",").length < 250);
  const validaciones = dv.length ? `<dataValidations count="${dv.length}">${dv.map((v) => `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Valor no válido" error="${esc(`Elige uno de: ${v.lista.join(", ")}`)}" sqref="${col(v.columna)}${filaCols + 1}:${col(v.columna)}${filaCols + (v.filas ?? 1000)}"><formula1>${esc(`"${v.lista.join(",")}"`)}</formula1></dataValidation>`).join("")}</dataValidations>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${filaCols}" topLeftCell="A${filaCols + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${filas.join("")}</sheetData>${validaciones}</worksheet>`;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF555555"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3E6D3"/></patternFill></fill></fills>
<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" fontId="2" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Arma el .xlsx (bytes) de las hojas dadas. */
export function libroXlsx(hojas: Hoja[]): Buffer {
  const nombres = hojas.map((h, i) => (h.nombre.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim() || `Hoja ${i + 1}`));
  const archivos: [string, string][] = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", ESTILOS],
    ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h)] as [string, string]),
  ];
  return zip(archivos.map(([n, t]) => [n, Buffer.from(t, "utf8")]));
}

/** ZIP con compresión deflate (método 8). Fecha fija: el mismo contenido da los mismos bytes. */
export function zip(archivos: [string, Buffer][]): Buffer {
  const locales: Buffer[] = [], centrales: Buffer[] = [];
  let offset = 0;
  for (const [nombre, datos] of archivos) {
    const n = Buffer.from(nombre, "utf8"), comp = deflateRawSync(datos), crc = crc32(datos);
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x0800, 6); loc.writeUInt16LE(8, 8);
    loc.writeUInt16LE(0, 10); loc.writeUInt16LE(0x21, 12); loc.writeUInt32LE(crc, 14); loc.writeUInt32LE(comp.length, 18); loc.writeUInt32LE(datos.length, 22);
    loc.writeUInt16LE(n.length, 26); loc.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x21, 14); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(datos.length, 24);
    cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(offset, 42);
    locales.push(loc, n, comp); centrales.push(cen, n);
    offset += loc.length + n.length + comp.length;
  }
  const central = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(archivos.length, 8); fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(central.length, 12); fin.writeUInt32LE(offset, 16);
  return Buffer.concat([...locales, central, fin]);
}
