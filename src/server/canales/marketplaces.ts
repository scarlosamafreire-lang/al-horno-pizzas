// Adaptadores de PedidosYa y Uber Eats: DESACTIVADOS hasta autorización, credenciales y aprobación de cada plataforma.
// Lo verificado en la documentación oficial (docs/integraciones-plataformas.md):
//  · Uber Eats: webhook `orders.notification` firmado con X-Uber-Signature = HMAC-SHA256 hex del cuerpo con el client
//    secret; el detalle se obtiene con GET /eats/order/{id}; aceptar/rechazar antes de 11,5 min.
//  · PedidosYa (Delivery Hero POS plugin): webhooks "Order Dispatch" y "Order Status Update" sobre HTTPS con lista de IP;
//    el esquema de autenticación y los campos exactos están en apidocs protegidos por NDA → formato PROVISIONAL.
// Aquí ambos llegan a un formato interno común, se deduplican por (canal, local, id externo) y se mapean al catálogo.
import { createHmac, timingSafeEqual } from "node:crypto";
import { q, q1, transaccion } from "../db";
import { falla } from "../errores";
import { auditar } from "../auditoria";
import { crearPedido, cancelarPedido, type ItemEntrada } from "../pedidos";
import { integracion, type Actor } from "../seguridad/permisos";
import type { Modalidad } from "../recetas";

export type CanalExterno = "pedidosya" | "ubereats";

/** Formato interno normalizado (el simulador y los adaptadores reales lo producen). */
export type PedidoExterno = {
  id_externo: string; local_externo: string; tipo_entrega: "delivery" | "pickup";
  items: { codigo: string; cantidad: number; modificadores?: string[]; notas?: string }[];
  total_centavos: number; descuento_centavos?: number; descuento_financiado_por?: "local" | "plataforma"; envio_centavos?: number; pagado: boolean; notas?: string;
};

export function firmaUber(cuerpo: string, secreto: string) { return createHmac("sha256", secreto).update(cuerpo).digest("hex"); }
export function validarFirmaUber(cuerpo: string, firma: string | null, secreto: string) {
  if (!firma || !secreto) return false;
  const a = Buffer.from(firmaUber(cuerpo, secreto)), b = Buffer.from(firma.toLowerCase());
  return a.length === b.length && timingSafeEqual(a, b);
}
export function validarTokenPedidosYa(autorizacion: string | null, token: string) {
  if (!autorizacion?.startsWith("Bearer ") || !token) return false;
  const a = Buffer.from(autorizacion.slice(7)), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const habilitado = (canal: CanalExterno) => process.env[canal === "pedidosya" ? "PEDIDOSYA_HABILITADO" : "UBEREATS_HABILITADO"] === "si";

/** Traduce códigos externos a productos/tamaños/extras locales; marca mapeo incompleto si falta alguno. */
export async function mapear(canal: CanalExterno, p: PedidoExterno) {
  const faltan: string[] = [];
  const items: ItemEntrada[] = [];
  for (const it of p.items) {
    const m = await q1<{ producto_id: string | null; tamano_id: string | null }>("select producto_id, tamano_id from mapeos_externos where canal=$1 and codigo_externo=$2 and producto_id is not null", [canal, it.codigo]);
    if (!m) { faltan.push(it.codigo); continue; }
    const extras: string[] = [];
    for (const mod of it.modificadores ?? []) {
      const e = await q1<{ extra_id: string }>("select extra_id from mapeos_externos where canal=$1 and codigo_externo=$2 and extra_id is not null", [canal, mod]);
      if (!e) faltan.push(mod); else extras.push(e.extra_id);
    }
    const prod = await q1<{ usa_masa: boolean }>("select usa_masa from productos where id=$1", [m.producto_id]);
    const masa = prod?.usa_masa ? await q1<{ id: string }>("select id from masas where activa order by codigo limit 1") : null;
    items.push({ producto_id: m.producto_id!, tamano_id: m.tamano_id, masa_id: masa?.id ?? null, extras, cantidad: it.cantidad, notas: it.notas, codigo_externo: it.codigo });
  }
  return { items, faltan };
}

export function validarPedidoExterno(p: PedidoExterno) {
  if (!p || typeof p !== "object") throw falla("VALIDACION", "Carga útil vacía.");
  if (!/^[\w.:-]{1,80}$/.test(String(p.id_externo ?? ""))) throw falla("VALIDACION", "id_externo no válido.");
  if (!/^[\w.:-]{1,60}$/.test(String(p.local_externo ?? ""))) throw falla("VALIDACION", "local_externo no válido.");
  if (!["delivery", "pickup"].includes(p.tipo_entrega)) throw falla("VALIDACION", "tipo_entrega no válido.");
  if (!Array.isArray(p.items) || !p.items.length || p.items.length > 40) throw falla("VALIDACION", "items no válidos.");
  for (const i of p.items) if (!Number.isInteger(i.cantidad) || i.cantidad < 1 || i.cantidad > 50 || typeof i.codigo !== "string") throw falla("VALIDACION", "Ítem externo no válido.");
  if (!Number.isInteger(p.total_centavos) || p.total_centavos < 0) throw falla("VALIDACION", "Total no válido.");
}

/** Registra un evento entrante (deduplicado por id de evento) y crea o actualiza el pedido. */
export async function recibirPedidoExterno(canal: CanalExterno, idEvento: string, p: PedidoExterno, opciones: { simulado: boolean; firmaValida: boolean; actor?: Actor; manual?: boolean }) {
  validarPedidoExterno(p);
  return transaccion(async (tx) => {
    const ev = await q1<{ id: string }>("insert into eventos_entrantes(canal, id_evento, firma_valida, simulado, tipo, payload) values ($1,$2,$3,$4,'pedido',$5) on conflict do nothing returning id",
      [canal, idEvento, opciones.firmaValida, opciones.simulado, JSON.stringify(p)], tx);
    if (!ev) {
      const prev = await q1<{ pedido_id: string | null }>("select pedido_id from eventos_entrantes where canal=$1 and id_evento=$2", [canal, idEvento], tx);
      if (opciones.manual) throw falla("CONFLICTO", "Ese pedido de plataforma ya se registró a mano.", { pedido_id: prev?.pedido_id ?? null });
      return { duplicado: true, pedido_id: prev?.pedido_id ?? null, advertencias: ["Evento repetido: ignorado."] };
    }
    const { items, faltan } = await mapear(canal, p);
    const modalidad: Modalidad = p.tipo_entrega === "delivery" ? "domicilio" : "retirar";
    const r = await crearPedido(tx, opciones.actor ?? integracion(canal), {
      canal, modalidad, items: faltan.length ? [] : items, local_externo: p.local_externo, id_externo: p.id_externo, notas: p.notas ?? "", ingreso_manual: opciones.manual ?? false,
      nombre_cliente: `${canal === "pedidosya" ? "PedidosYa" : "Uber Eats"} ${p.id_externo.slice(-6)}`,
      externo: { total_centavos: p.total_centavos, descuento_centavos: p.descuento_centavos, descuento_financiado_por: p.descuento_financiado_por, envio_centavos: p.envio_centavos, pagado: p.pagado, mapeo_incompleto: faltan.length > 0 },
    });
    await q("update eventos_entrantes set pedido_id=$2, resultado=$3 where id=$1", [ev.id, r.id, r.duplicado ? "duplicado" : faltan.length ? `mapeo incompleto: ${faltan.join(", ")}` : "registrado"], tx);
    return { ...r, faltan };
  });
}

/** Cancelación notificada por la plataforma (Order Status Update / orders.cancel). */
export async function cancelacionExterna(canal: CanalExterno, idEvento: string, d: { id_externo: string; local_externo: string; motivo: string }, simulado: boolean) {
  return transaccion(async (tx) => {
    const ev = await q1<{ id: string }>("insert into eventos_entrantes(canal, id_evento, firma_valida, simulado, tipo, payload) values ($1,$2,true,$3,'cancelacion',$4) on conflict do nothing returning id", [canal, idEvento, simulado, JSON.stringify(d)], tx);
    if (!ev) return { duplicado: true };
    const p = await q1<{ id: string; estado: string }>("select id, estado from pedidos where canal=$1 and local_externo=$2 and id_externo=$3", [canal, d.local_externo, d.id_externo], tx);
    if (!p) throw falla("NO_ENCONTRADO", "Pedido externo no registrado.");
    if (["finalizado", "cancelado"].includes(p.estado)) return { duplicado: false, sin_cambios: true };
    const actor: Actor = { usuarioId: null, nombre: `Integración ${canal}`, rol: null, tipo: "sistema" }; // la plataforma decide la cancelación; queda auditada
    const r = await cancelarPedido(tx, actor, p.id, `Cancelado por ${canal}: ${d.motivo}`.slice(0, 200));
    await q("update eventos_entrantes set pedido_id=$2, resultado='cancelado' where id=$1", [ev.id, p.id], tx);
    return { duplicado: false, ...r };
  });
}

/** Acciones salientes (aceptar, rechazar, listo, despachado): sin credenciales NO se envían; quedan registradas. */
export async function accionSaliente(canal: CanalExterno, pedidoId: string, accion: string, actor: Actor) {
  const enviado = false; // ningún adaptador real está habilitado en esta fase
  await transaccion((tx) => auditar(tx, actor, "integracion.salida_no_enviada", "pedido", pedidoId, { canal, accion, motivo: habilitado(canal) ? "adaptador real pendiente de credenciales" : "integración desactivada" }));
  return { enviado };
}

export async function guardarMapeo(actor: Actor, d: { canal: CanalExterno; codigo_externo: string; producto_id?: string | null; tamano_id?: string | null; extra_id?: string | null }) {
  if (!/^[\w.:-]{1,60}$/.test(d.codigo_externo)) throw falla("VALIDACION", "Código externo no válido.");
  return transaccion(async (tx) => {
    await q(`insert into mapeos_externos(canal, codigo_externo, producto_id, tamano_id, extra_id) values ($1,$2,$3,$4,$5)
             on conflict (canal, codigo_externo) do update set producto_id=excluded.producto_id, tamano_id=excluded.tamano_id, extra_id=excluded.extra_id`,
      [d.canal, d.codigo_externo, d.producto_id ?? null, d.tamano_id ?? null, d.extra_id ?? null], tx);
    await auditar(tx, actor, "integracion.mapeo", "mapeo", `${d.canal}:${d.codigo_externo}`, d);
  });
}
