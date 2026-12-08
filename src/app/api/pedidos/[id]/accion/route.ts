import { exigirReautenticacion } from "@/server/seguridad/sesiones";
import { ruta, uuid, entero, texto } from "@/server/http";
import { transaccion, q1 } from "@/server/db";
import { falla } from "@/server/errores";
import { avanzarCocina, cerrarPedido, cancelarPedido, emitirComanda, aceptarExterno, rechazarExterno, nuevoTracker, revocarTracker, recuperarInsumo } from "@/server/pedidos";
import { cobrar, verificarTransferencia, rechazarTransferencia } from "@/server/caja";
import { crearFactura, transmitir } from "@/server/fiscal/emision";
import { encolarCaja, procesarCola, textoTicket } from "@/server/impresion";
import { leerConfig } from "@/server/config";
import { accionSaliente } from "@/server/canales/marketplaces";
import { urlTracker } from "@/server/canales/whatsapp";
import { q } from "@/server/db";

type B = Record<string, unknown> & { accion: string; version?: number };

export const POST = ruta<B>(null, async ({ usuario, req, cuerpo: b }) => {
  const id = uuid(new URL(req.url).pathname.split("/")[3]);
  const v = typeof b.version === "number" ? b.version : undefined;
  let resultado: unknown = { ok: true };
  switch (b.accion) {
    case "emitir_comanda": resultado = await transaccion((tx) => emitirComanda(tx, usuario, id)); break;
    case "en_horno": case "listo": await transaccion((tx) => avanzarCocina(tx, usuario, id, b.accion as "en_horno" | "listo", v)); break;
    case "entregar_mostrador": case "servir": case "retirar": case "despachar": case "confirmar_entrega":
      await transaccion((tx) => cerrarPedido(tx, usuario, id, b.accion as never, { repartidor: texto(b.repartidor, 80), evidencia: texto(b.evidencia, 200), version: v })); break;
    case "cancelar":
      // anular un pedido con dinero recibido es sensible: exige contraseña reciente
      if (((await q1<{ p: string }>("select estado_pago p from pedidos where id=$1", [id]))?.p ?? "").match(/^pagado/)) exigirReautenticacion(usuario, "cancelar un pedido con pago registrado");
      resultado = await transaccion((tx) => cancelarPedido(tx, usuario, id, String(b.motivo ?? ""), v)); break;
    case "aceptar": resultado = await transaccion((tx) => aceptarExterno(tx, usuario, id)); await canalSaliente(id, "aceptar"); break;
    case "rechazar": await transaccion((tx) => rechazarExterno(tx, usuario, id, String(b.motivo ?? "Sin disponibilidad"))); await canalSaliente(id, "rechazar"); break;
    case "cobrar": resultado = await transaccion((tx) => cobrar(tx, usuario, id, { metodo: b.metodo as never, monto_centavos: entero(b.monto_centavos), recibido_centavos: b.recibido_centavos == null ? undefined : entero(b.recibido_centavos), banco: texto(b.banco, 60), referencia: texto(b.referencia, 40), fecha_abono: texto(b.fecha_abono, 10), clave_idempotencia: texto(b.clave_idempotencia, 80) })); break;
    case "verificar_transferencia": resultado = await transaccion((tx) => verificarTransferencia(tx, usuario, id, { banco: String(b.banco ?? ""), referencia: String(b.referencia ?? ""), fecha_abono: String(b.fecha_abono ?? ""), monto_centavos: entero(b.monto_centavos), clave_idempotencia: texto(b.clave_idempotencia, 80) })); break;
    case "rechazar_transferencia": await transaccion((tx) => rechazarTransferencia(tx, usuario, id, String(b.motivo ?? ""))); break;
    case "factura": {
      const f = await transaccion((tx) => crearFactura(tx, usuario, id, (b.comprador ?? { tipo: "consumidor_final" }) as never));
      resultado = { ...f, envio: await transmitir(usuario, f.id) }; break;
    }
    case "ticket": case "precuenta": resultado = await imprimirTicket(id, b.accion, usuario); break;
    case "tracker_nuevo": { const t = await transaccion((tx) => nuevoTracker(tx, usuario, id)); resultado = { url: urlTracker(t) }; break; }
    case "tracker_revocar": await transaccion((tx) => revocarTracker(tx, usuario, id)); break;
    case "recuperar": await transaccion((tx) => recuperarInsumo(tx, usuario, id, uuid(b.insumo_id), Number(b.cantidad), String(b.verificacion ?? ""))); break;
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
  await transaccion((tx) => procesarCola(tx));
  if (["listo", "despachar"].includes(b.accion)) await canalSaliente(id, b.accion);
  return resultado ?? { ok: true };

  async function canalSaliente(pid: string, accion: string) {
    const p = await q1<{ canal: string }>("select canal from pedidos where id=$1", [pid]);
    if (p && (p.canal === "pedidosya" || p.canal === "ubereats")) await accionSaliente(p.canal, pid, accion, usuario);
  }
});

async function imprimirTicket(id: string, tipo: "ticket" | "precuenta", usuario: Parameters<typeof crearFactura>[1]) {
  const { exigir } = await import("@/server/guardias");
  exigir(usuario, "pos.vender");
  const p = await q1<{ numero: number; canal: string; modalidad: string; creado_en: Date; mesa: string | null; subtotal_centavos: string; descuento_centavos: string; envio_centavos: string; total_centavos: string }>("select * from pedidos where id=$1", [id]);
  if (!p) throw falla("NO_ENCONTRADO", "Pedido no encontrado.");
  const items = await q<{ cantidad: number; descripcion: string; total_centavos: string; extras: { nombre: string }[] }>("select cantidad, descripcion, total_centavos, extras from pedido_items where pedido_id=$1 order by id", [id]);
  const pagos = await q<{ metodo: string; monto_centavos: string }>("select metodo, monto_centavos from pagos where pedido_id=$1 and estado='confirmado'", [id]);
  const cfg = await leerConfig();
  const contenido = textoTicket({ ...p, subtotal_centavos: Number(p.subtotal_centavos), descuento_centavos: Number(p.descuento_centavos), envio_centavos: Number(p.envio_centavos), total_centavos: Number(p.total_centavos),
    items: items.map((i) => ({ ...i, total_centavos: Number(i.total_centavos) })), pagos: pagos.map((x) => ({ metodo: x.metodo, monto_centavos: Number(x.monto_centavos) })) }, tipo, cfg.nombre_comercial);
  const r = await transaccion((tx) => encolarCaja(tx, tipo, `${tipo}:${id}:original`, contenido, id));
  if (r.duplicado) throw falla("CONFLICTO", "Ese documento ya se imprimió: usa Reimprimir (copia autorizada) en la cola de impresión.");
  return { ok: true, trabajo_id: r.id };
}
