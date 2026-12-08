// Etiquetas visibles compartidas por cliente y servidor (sin dependencias de base de datos).
export const CANAL: Record<string, string> = { mostrador: "Mostrador", whatsapp: "WhatsApp", pedidosya: "PedidosYa", ubereats: "Uber Eats" };
export const MODALIDAD: Record<string, string> = { para_llevar: "Para llevar", servir: "Para servir", retirar: "Para retirar", domicilio: "A domicilio" };
export const ESTADO: Record<string, string> = {
  recibido: "Recibido", pendiente_pago: "Esperando pago", confirmado: "Confirmado", en_preparacion: "En preparación", en_horno: "En horno",
  listo: "Listo", en_camino: "En camino", finalizado: "Finalizado", cancelado: "Cancelado",
};
export const PAGO: Record<string, string> = { pendiente: "Por cobrar", por_verificar: "Transferencia por verificar", pagado: "Pagado", pagado_plataforma: "Cobrado por la plataforma", reembolsado: "Reembolsado", rechazado: "Pago rechazado" };
export const FISCAL: Record<string, string> = { pendiente: "Sin comprobante", emitido: "Comprobante enviado", autorizado: "Autorizado por el SRI", simulado: "Simulado · sin validez tributaria", rechazado: "Rechazado por SRI", incidencia: "Incidencia fiscal", no_requerido: "No requiere comprobante", no_aplica: "No aplica" };
export const CIERRE: Record<string, string> = { entregado_mostrador: "Entregado en mostrador", servido: "Servido en mesa", retirado: "Retirado", entregado_domicilio: "Entregado a domicilio" };
export const ROL: Record<string, string> = { propietaria: "Propietaria", administracion: "Administración", caja: "Caja", cocina: "Cocina", despacho: "Despacho", consulta: "Consulta" };
export const COMPROBANTE: Record<string, string> = {
  firmado: "Firmado, sin enviar", enviado: "Enviado", recibido: "Recibido por SRI", en_proceso: "En proceso", devuelto: "Devuelto", autorizado: "Autorizado por el SRI", autorizado_simulado: "Simulación local · sin validez tributaria",
  no_autorizado: "No autorizado", error_envio: "Sin respuesta del SRI", anulado_nc: "Anulado con nota de crédito",
};
export const IMPRESION: Record<string, string> = { pendiente: "En cola", enviando: "Enviando", impreso: "Impreso", error: "Error", incierto: "Sin confirmar", cancelado: "Descartado" };

/** Acción que cierra el pedido según su modalidad. */
export const ACCION_CIERRE: Record<string, { accion: string; texto: string }> = {
  para_llevar: { accion: "entregar_mostrador", texto: "Entregar en mostrador" },
  servir: { accion: "servir", texto: "Servir en mesa" },
  retirar: { accion: "retirar", texto: "Marcar retirado" },
  domicilio: { accion: "despachar", texto: "Despachar con repartidor" },
};

export const usd = (c: number | string | null | undefined) => {
  if (c == null || c === "") return "—";
  const n = Number(c);
  return `${n < 0 ? "−" : ""}$${(Math.abs(n) / 100).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
export const hora = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", timeZone: "America/Guayaquil", hourCycle: "h23" }) : "—");
export const fecha = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString("es-EC", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Guayaquil", hourCycle: "h23" }) : "—");
export const fechaHora = (d: string | Date | null | undefined) => (d ? `${fecha(d)} ${hora(d)}` : "—");
export const cantidad = (n: number | string, unidad: string) => `${Number(n).toLocaleString("es-EC", { maximumFractionDigits: 3 })} ${unidad}`;
export const hoyEc = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);

/** "1 pedido", "3 pedidos": evita plurales rotos en textos con cantidades. */
export const cuenta = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;
/** Importe que se resta (costos, gastos, comisiones): el signo «−» solo aparece si hay importe; nunca «−$0,00». */
export const menos = (c: number | string | null | undefined) => (c != null && c !== "" && Number(c) > 0 ? usd(-Number(c)) : usd(c));
/** Porcentaje con coma decimal (es-EC), como el resto de cifras: 72,4 %. */
export const pct = (n: number | string | null | undefined) => (n == null || n === "" ? "—" : `${Number(n).toLocaleString("es-EC", { maximumFractionDigits: 1 })} %`);
/** Minutos legibles: «< 1 min» en vez de «0 min» (corto: cabe en la cifra grande del panel). */
export const minutos = (n: number | null | undefined) => (n == null ? "—" : n < 1 ? "< 1 min" : `${Math.round(n)} min`);
