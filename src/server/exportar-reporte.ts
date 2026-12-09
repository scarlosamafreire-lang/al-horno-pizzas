// AHP-004 §6: exportación de reportes a Excel, PDF y CSV. Cada archivo lleva los filtros, la fecha y hora de
// generación (Ecuador), el usuario responsable y, fuera de producción, la marca DEMOSTRACIÓN · DATOS FICTICIOS.
import { libroXlsx, type Celda } from "@/lib/exportar/xlsx";
import { reportePdf } from "@/lib/exportar/pdf";
import { celdaCsv } from "./finanzas";
import type { Filtros, Reporte } from "./reportes";

const CANAL: Record<string, string> = { mostrador: "Mostrador", whatsapp: "WhatsApp", pedidosya: "PedidosYa", ubereats: "Uber Eats" };
const MODALIDAD: Record<string, string> = { para_llevar: "Para llevar", servir: "Para servir", retirar: "Para retirar", domicilio: "A domicilio" };

/** Fuera de producción todo reporte se marca como demostración (fail-closed: sin AHP_AMBIENTE se marca igual). */
export const esDemostracion = () => process.env.AHP_AMBIENTE !== "produccion";

export function descripcionFiltros(f: Filtros, nombres: { producto?: string | null; categoria?: string | null; usuario?: string | null }, r: Reporte) {
  const partes = [`del ${f.desde} al ${f.hasta}`];
  if (f.canal) partes.push(`canal ${CANAL[f.canal] ?? f.canal}`);
  if (f.modalidad) partes.push(`modalidad ${MODALIDAD[f.modalidad] ?? f.modalidad}`);
  if (f.producto_id) partes.push(`producto ${nombres.producto ?? "?"}`);
  if (f.categoria_id) partes.push(`categoría ${nombres.categoria ?? "?"}`);
  if (f.usuario_id) partes.push(`usuario ${nombres.usuario ?? "?"}`);
  if (f.metodo) partes.push(`forma de pago ${f.metodo}`);
  if (r.id === "ventas_periodo") partes.push(`agrupado por ${f.agrupar === "mes" ? "mes" : f.agrupar === "semana" ? "semana" : "día"}`);
  if (r.filtros_no_aplican.length) partes.push(`(no aplica a este reporte: ${r.filtros_no_aplican.join(", ")})`);
  return partes.join(" · ");
}

const ahoraEc = () => new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", dateStyle: "short", timeStyle: "short" }).format(new Date());
const fecha = (v: unknown) => (v instanceof Date ? new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", dateStyle: "short", timeStyle: String(v.toISOString()).endsWith("T05:00:00.000Z") ? undefined : "short" }).format(v) : String(v ?? ""));
const ESTADO = { completo: "Completo", incompleto: "INCOMPLETO: faltan datos (ver notas)", estimado: "Contiene estimaciones (ver notas)" };

/** Valor de celda: dinero en dólares (número), cantidades como número, fechas legibles, lo demás texto. */
function valor(v: unknown, tipo: string): Celda {
  if (v == null || v === "") return null;
  if (tipo === "usd") return Math.round(Number(v)) / 100;
  if (tipo === "numero" || tipo === "cantidad" || tipo === "pct" || tipo === "minutos") return Number(v);
  if (tipo === "fecha") return fecha(v);
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return CANAL[String(v)] ?? MODALIDAD[String(v)] ?? String(v);
}

export function exportar(r: Reporte, formato: "xlsx" | "pdf" | "csv", filtrosTexto: string, usuario: string) {
  const generado = ahoraEc();
  const demo = esDemostracion();
  const titulos = r.columnas.map((c) => (c.tipo === "usd" ? `${c.titulo} (USD)` : c.tipo === "pct" ? `${c.titulo}` : c.tipo === "minutos" ? `${c.titulo} (min)` : c.titulo));
  const filas = r.filas.map((f) => r.columnas.map((c) => valor(f[c.clave], c.tipo)));
  const notas = [`Estado: ${ESTADO[r.estado]}`, ...r.notas];
  const archivo = `${r.id}-${new Date().toISOString().slice(0, 10)}${demo ? "-DEMO" : ""}`;
  if (formato === "xlsx") {
    const cuerpo = libroXlsx([{ nombre: r.titulo, columnas: titulos, filas,
      encabezado: [...(demo ? [["DEMOSTRACIÓN · DATOS FICTICIOS · SIN VALIDEZ CONTABLE NI TRIBUTARIA"]] : []), [`Al Horno Pizzas · ${r.titulo}`], [`Filtros: ${filtrosTexto}`], [`Generado: ${generado} · Responsable: ${usuario}`]],
      pie: notas }]);
    return { cuerpo, tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nombre: `${archivo}.xlsx` };
  }
  if (formato === "pdf") {
    const cuerpo = reportePdf({ titulo: r.titulo, filtros: filtrosTexto, generado, usuario, demostracion: demo,
      columnas: r.columnas.map((c, i) => ({ titulo: titulos[i], numerica: ["usd", "numero", "cantidad", "pct", "minutos"].includes(c.tipo) })),
      filas: filas.map((f, k) => f.map((c, i) => (typeof c === "number" && r.columnas[i].tipo === "usd" ? c.toFixed(2) : c === null && r.filas[k]._total ? "" : c ?? null))), notas });
    return { cuerpo: Buffer.from(cuerpo), tipo: "application/pdf", nombre: `${archivo}.pdf` };
  }
  const lineas = [...(demo ? ["DEMOSTRACIÓN · DATOS FICTICIOS"] : []), `${r.titulo}`, `Filtros: ${filtrosTexto}`, `Generado: ${generado} · Responsable: ${usuario}`, "",
    titulos.map(celdaCsv).join(";"), ...filas.map((f) => f.map(celdaCsv).join(";")), "", ...notas.map(celdaCsv)];
  return { cuerpo: Buffer.from(`﻿${lineas.join("\r\n")}`, "utf8"), tipo: "text/csv; charset=utf-8", nombre: `${archivo}.csv` };
}
