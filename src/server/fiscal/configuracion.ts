// Configuración tributaria del emisor. Al Horno: persona natural, RÉGIMEN GENERAL, NO obligada a llevar contabilidad,
// NO RIMPE (confirmado por Presidencia). Los datos del RUC se verifican antes de activar facturación real; aquí se
// usa un EMISOR FICTICIO (RUC 0000000000001) que no puede confundirse con uno real.
import { q, q1, type Tx } from "../db";
import { falla } from "../errores";
import { IVA_RATES } from "@/lib/sri/codes.js";

export type ConfigFiscal = {
  ruc: string; razon_social: string; nombre_comercial: string; dir_matriz: string; dir_establecimiento: string;
  estab: string; pto_emi: string; ambiente: "1" | "2";
  regimen: "general"; obligado_contabilidad: "NO";
  iva_por_defecto: string; iva_envio: string; precios_incluyen_iva: true;
  formas_pago: { efectivo: string; transferencia: string; tarjeta: string; plataforma: string };
  excepcion_menores_4usd_habilitada: false;  // no se habilita sin verificación tributaria (AHP-001)
  demo: boolean;
};

export const CONFIG_FISCAL_DEMO: ConfigFiscal = {
  ruc: "0000000000001", razon_social: "EMISOR FICTICIO DE PRUEBAS", nombre_comercial: "AL HORNO PIZZAS (DEMO)",
  dir_matriz: "DIRECCIÓN FICTICIA DE PRUEBAS", dir_establecimiento: "DIRECCIÓN FICTICIA DE PRUEBAS",
  estab: "001", pto_emi: "001", ambiente: "1", regimen: "general", obligado_contabilidad: "NO",
  iva_por_defecto: "4", iva_envio: "4", precios_incluyen_iva: true,
  formas_pago: { efectivo: "01", transferencia: "20", tarjeta: "19", plataforma: "20" },
  excepcion_menores_4usd_habilitada: false, demo: true,
};

export async function leerConfigFiscal(tx?: Tx): Promise<ConfigFiscal | null> {
  const r = await q1<{ valor: ConfigFiscal }>("select valor from configuracion where clave='fiscal'", [], tx);
  return r?.valor ?? null;
}

export function produccionPermitida() { return process.env.SRI_PRODUCCION_HABILITADA === "si"; }

export function validarConfigFiscal(c: ConfigFiscal): string[] {
  const e: string[] = [];
  if (!/^\d{10}001$/.test(c.ruc)) e.push("RUC: 13 dígitos terminados en 001.");
  if (!c.razon_social?.trim()) e.push("Razón social requerida.");
  if (!c.dir_matriz?.trim()) e.push("Dirección matriz requerida.");
  if (!/^\d{3}$/.test(c.estab) || c.estab === "000") e.push("Establecimiento: 3 dígitos (001–999).");
  if (!/^\d{3}$/.test(c.pto_emi) || c.pto_emi === "000") e.push("Punto de emisión: 3 dígitos (001–999).");
  if (c.regimen !== "general") e.push("El régimen confirmado por Presidencia es el general (no RIMPE).");
  if (c.obligado_contabilidad !== "NO") e.push("Persona natural no obligada a llevar contabilidad: NO.");
  if (c.ambiente === "2" && !produccionPermitida()) e.push("El ambiente de producción está bloqueado en este entorno.");
  for (const k of ["iva_por_defecto", "iva_envio"] as const) if (!(IVA_RATES as Record<string, { vigente: boolean }>)[c[k]]?.vigente) e.push(`Tarifa de IVA no vigente en ${k}.`);
  if (c.excepcion_menores_4usd_habilitada) e.push("La excepción de comprobantes ≤ USD 4 no se habilita sin verificación tributaria.");
  return e;
}

export async function guardarConfigFiscal(tx: Tx, c: ConfigFiscal) {
  const errores = validarConfigFiscal(c);
  if (errores.length) throw falla("VALIDACION", errores.join(" "));
  await q(`insert into configuracion(clave, valor) values ('fiscal', $1) on conflict (clave) do update set valor = excluded.valor, actualizado_en = now()`, [JSON.stringify(c)], tx);
}
