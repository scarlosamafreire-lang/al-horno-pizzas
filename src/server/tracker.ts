// Al Horno Tracker: progreso del pedido por modalidad, con la misma fuente de verdad que caja y cocina.
// El enlace público usa un token aleatorio de 192 bits (solo su hash está en la base), no expone datos personales,
// se puede revocar y caduca 6 horas después del cierre. Nada avanza por reloj: la ETA es una estimación.
import { q, q1 } from "./db";
import { hashTracker } from "./pedidos";

export type Paso = { clave: string; titulo: string; detalle: string; estado: "hecho" | "actual" | "pendiente"; en: string | null };

type Fila = { numero: number; canal: string; modalidad: string; estado: string; estado_pago: string; cierre: string | null; creado_en: Date; comanda_emitida_en: Date | null;
  horno_en: Date | null; listo_en: Date | null; despachado_en: Date | null; finalizado_en: Date | null; cancelado_en: Date | null; eta_min: number | null; eta_max: number | null;
  mesa: string | null; hora_pactada: Date | null; id: string };

const ORDEN = ["recibido", "pendiente_pago", "confirmado", "en_preparacion", "en_horno", "listo", "en_camino", "finalizado"];

export function construirPasos(p: Fila, usaHorno: boolean): Paso[] {
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  const pasos: (Omit<Paso, "estado"> & { alcanzado: boolean })[] = [];
  const idx = ORDEN.indexOf(p.estado);
  const llego = (e: string) => p.estado !== "cancelado" && idx >= ORDEN.indexOf(e);
  pasos.push({ clave: "recibido", titulo: "Pedido recibido", detalle: `#${p.numero}`, en: iso(p.creado_en), alcanzado: true });
  if (p.canal === "whatsapp") pasos.push({ clave: "pago", titulo: "Pago verificado", detalle: p.estado_pago === "pagado" ? "Transferencia confirmada por caja" : p.estado_pago === "por_verificar" ? "Verificando tu transferencia en el banco" : "Esperando tu transferencia", en: null, alcanzado: p.estado_pago === "pagado" });
  pasos.push({ clave: "preparando", titulo: "En preparación", detalle: "La comanda llegó a cocina", en: iso(p.comanda_emitida_en), alcanzado: llego("en_preparacion") });
  if (usaHorno) pasos.push({ clave: "horno", titulo: "En el horno", detalle: "Horneando", en: iso(p.horno_en), alcanzado: llego("en_horno") || (llego("listo") && Boolean(p.horno_en)) });
  const listo: Record<string, string> = { para_llevar: "Listo para entregar", servir: "Listo para servir", retirar: "Listo para retirar", domicilio: "Listo para despacho" };
  pasos.push({ clave: "listo", titulo: listo[p.modalidad], detalle: p.modalidad === "retirar" ? "Puedes pasar por tu pedido" : p.modalidad === "servir" ? `Mesa ${p.mesa ?? ""}`.trim() : "", en: iso(p.listo_en), alcanzado: llego("listo") });
  if (p.modalidad === "domicilio") pasos.push({ clave: "en_camino", titulo: "En camino", detalle: "Entregado al repartidor", en: iso(p.despachado_en), alcanzado: llego("en_camino") });
  const fin: Record<string, string> = { para_llevar: "Entregado en mostrador", servir: "Servido en mesa", retirar: "Retirado", domicilio: "Entregado" };
  pasos.push({ clave: "final", titulo: fin[p.modalidad], detalle: p.modalidad === "domicilio" ? "Confirmado con evidencia de entrega" : "", en: iso(p.finalizado_en), alcanzado: p.estado === "finalizado" });
  // el horno es opcional: si se pasó directo a listo, no se marca como hecho
  // Paso "actual": el último alcanzado si es un proceso en curso (preparando, horno, en camino); si no, el siguiente.
  const ultimo = pasos.map((x) => x.alcanzado).lastIndexOf(true);
  const enCurso = ["preparando", "horno", "en_camino"].includes(pasos[ultimo]?.clave);
  const cerrado = p.estado === "finalizado" || p.estado === "cancelado";
  const actual = cerrado ? -1 : enCurso ? ultimo : ultimo + 1;
  return pasos.map((x, i) => ({ clave: x.clave, titulo: x.titulo, detalle: x.detalle, en: x.en,
    estado: (i === actual ? "actual" : x.alcanzado && i <= ultimo ? "hecho" : "pendiente") as Paso["estado"] }));
}

export function calcularTiempo(p: Pick<Fila, "comanda_emitida_en" | "eta_min" | "eta_max" | "estado">, ahora = new Date()) {
  if (!p.comanda_emitida_en || !p.eta_max) return null;
  const transcurrido = Math.floor((ahora.getTime() - new Date(p.comanda_emitida_en).getTime()) / 60_000);
  const activo = ["en_preparacion", "en_horno"].includes(p.estado);
  return {
    desde: new Date(p.comanda_emitida_en).toISOString(), eta_min: p.eta_min, eta_max: p.eta_max, transcurrido_min: transcurrido,
    estimado_listo: new Date(new Date(p.comanda_emitida_en).getTime() + p.eta_max * 60_000).toISOString(),
    retrasado: activo && transcurrido > p.eta_max,
  };
}

export async function seguimientoPublico(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const p = await q1<Fila & { tracker_revocado_en: Date | null }>("select * from pedidos where tracker_hash=$1", [hashTracker(token)]);
  if (!p || p.tracker_revocado_en) return null;
  const cierre = p.finalizado_en ?? p.cancelado_en;
  if (cierre && Date.now() - new Date(cierre).getTime() > 6 * 3600_000) return null;
  const cfg = await q1<{ valor: { usa_horno_como_estado?: boolean; nombre_comercial?: string } }>("select valor from configuracion where clave='negocio'");
  const usaHorno = cfg?.valor?.usa_horno_como_estado ?? true;
  const items = await q<{ cantidad: number; descripcion: string }>("select cantidad, descripcion from pedido_items where pedido_id=$1 order by id", [p.id]);
  return {
    numero: p.numero, canal: p.canal, modalidad: p.modalidad, estado: p.estado, cancelado: p.estado === "cancelado",
    pasos: construirPasos(p, usaHorno), tiempo: calcularTiempo(p), hora_pactada: p.hora_pactada ? new Date(p.hora_pactada).toISOString() : null,
    items, actualizado: new Date().toISOString(), negocio: cfg?.valor?.nombre_comercial ?? "Al Horno Pizzas",
  };
}
