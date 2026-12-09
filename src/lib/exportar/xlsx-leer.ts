// AHP-004 §8: lectura mínima de un .xlsx subido (plantillas de carga de datos), sin dependencias.
// Solo lee: celdas de texto compartido, texto en línea, números y booleanos de UNA hoja (la llamada «Datos» o, si no
// existe, la primera). No evalúa fórmulas (toma el último valor calculado que guardó Excel). Defensas: tamaño máximo del
// archivo, del contenido descomprimido de cada parte y del total (contra «bombas zip»), y número máximo de filas.
import { inflateRawSync } from "node:zlib";

const MAX_ARCHIVO = 3 * 1024 * 1024, MAX_PARTE = 20 * 1024 * 1024, MAX_FILAS = 5000;

export class XlsxInvalido extends Error {}

function entradas(buf: Buffer) {
  if (buf.length > MAX_ARCHIVO) throw new XlsxInvalido("Archivo demasiado grande (máximo 3 MB).");
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new XlsxInvalido("No es un archivo .xlsx válido.");
  const n = buf.readUInt16LE(fin + 10), inicio = buf.readUInt32LE(fin + 16);
  const mapa = new Map<string, () => string>();
  let p = inicio, total = 0;
  for (let k = 0; k < n; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxInvalido("No es un archivo .xlsx válido.");
    const metodo = buf.readUInt16LE(p + 10), comp = buf.readUInt32LE(p + 20), largo = buf.readUInt32LE(p + 24);
    const ln = buf.readUInt16LE(p + 28), le = buf.readUInt16LE(p + 30), lc = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nombre = buf.subarray(p + 46, p + 46 + ln).toString("utf8");
    p += 46 + ln + le + lc;
    if (largo > MAX_PARTE) throw new XlsxInvalido("El archivo contiene partes demasiado grandes.");
    total += largo;
    if (total > MAX_PARTE * 2) throw new XlsxInvalido("El archivo descomprimido es demasiado grande.");
    mapa.set(nombre, () => {
      if (off + 30 > buf.length || buf.readUInt32LE(off) !== 0x04034b50) throw new XlsxInvalido("Archivo .xlsx dañado.");
      const d = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const datos = buf.subarray(d, d + comp);
      if (metodo === 0) return datos.toString("utf8");
      if (metodo !== 8) throw new XlsxInvalido("Compresión no admitida.");
      return inflateRawSync(datos, { maxOutputLength: MAX_PARTE }).toString("utf8");
    });
  }
  return mapa;
}

const desesc = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-f]+));/gi, (_, e, d, x) =>
  d ? String.fromCodePoint(Number(d)) : x ? String.fromCodePoint(parseInt(x, 16)) : ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" } as Record<string, string>)[e.toLowerCase()]);
const textos = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g)].map((m) => desesc(m[1] ?? "")).join("");
const colIdx = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const numTexto = (v: string) => { const n = Number(v); return Number.isFinite(n) ? String(Number(n.toPrecision(12))) : v; };

/** Devuelve las filas (texto) de la hoja «Datos» o la primera. */
export function leerXlsx(buf: Buffer, hojaPreferida = "Datos"): string[][] {
  const z = entradas(buf);
  const wb = z.get("xl/workbook.xml")?.() ?? "";
  const rels = z.get("xl/_rels/workbook.xml.rels")?.() ?? "";
  const hojas = [...wb.matchAll(/<sheet\b[^>]*\bname="([^"]*)"[^>]*\br:id="([^"]*)"/g)].map((m) => ({ nombre: desesc(m[1]), rid: m[2] }));
  if (!hojas.length) throw new XlsxInvalido("El libro no tiene hojas.");
  const elegida = hojas.find((h) => h.nombre.toLowerCase() === hojaPreferida.toLowerCase()) ?? hojas[0];
  const destino = new RegExp(`<Relationship\\b[^>]*\\bId="${elegida.rid.replace(/[^\w]/g, "")}"[^>]*\\bTarget="([^"]+)"`).exec(rels)?.[1]
    ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${elegida.rid.replace(/[^\w]/g, "")}"`).exec(rels)?.[1];
  if (!destino) throw new XlsxInvalido("No se encontró la hoja de datos.");
  const ruta = destino.startsWith("/") ? destino.slice(1) : `xl/${destino.replace(/^\.\//, "")}`;
  const hoja = z.get(ruta)?.();
  if (!hoja) throw new XlsxInvalido("No se encontró la hoja de datos.");
  const compartidos = [...(z.get("xl/sharedStrings.xml")?.() ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]));
  const filas: string[][] = [];
  for (const m of hoja.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    if (filas.length >= MAX_FILAS) throw new XlsxInvalido(`Máximo ${MAX_FILAS} filas.`);
    const fila: string[] = [];
    for (const c of (m[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], cuerpo = c[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1], t = /\bt="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      let valor = "";
      if (t === "s") valor = compartidos[Number(v)] ?? "";
      else if (t === "inlineStr") valor = textos(cuerpo);
      else if (t === "b") valor = v === "1" ? "si" : "no";
      else if (t === "str" || t === "e") valor = desesc(v ?? "");
      else if (v != null) valor = numTexto(v);
      const i = ref ? colIdx(ref) : fila.length;
      if (i > 200) continue;
      while (fila.length < i) fila.push("");
      fila[i] = valor.trim();
    }
    filas.push(fila);
  }
  return filas;
}

/** Filas → CSV canónico (separador «;», comillas cuando hace falta). La huella SHA-256 de la carga se calcula sobre esto. */
export function filasACsv(filas: string[][]) {
  const celda = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  // se descartan filas vacías y filas de instrucciones que empiecen por «#»
  const utiles = filas.filter((f) => f.some((x) => x !== "") && !(f[0] ?? "").startsWith("#"));
  const ancho = utiles[0]?.length ?? 0; // las filas se completan al ancho del encabezado (Excel omite celdas vacías al final)
  return utiles.map((f) => Array.from({ length: Math.max(ancho, f.length) }, (_, i) => celda(f[i] ?? "")).join(";")).join("\n");
}
