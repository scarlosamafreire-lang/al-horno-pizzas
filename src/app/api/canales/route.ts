import { randomUUID } from "node:crypto";
import { ruta, uuid } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { exigir } from "@/server/guardias";
import { auditar } from "@/server/auditoria";
import { procesarMensaje, responderHumano } from "@/server/canales/whatsapp";
import { recibirPedidoExterno, cancelacionExterna, guardarMapeo, habilitado, type PedidoExterno } from "@/server/canales/marketplaces";
import { procesarCola } from "@/server/impresion";

export const GET = ruta(["canales.gestionar", "canales.simular", "caja.verificar_transferencias"], async () => ({
  integraciones: (await q<{ canal: string }>("select * from integraciones order by canal")).map((i) => ({ ...i, real_habilitado: i.canal === "pedidosya" || i.canal === "ubereats" ? habilitado(i.canal) : i.canal === "whatsapp" ? process.env.WHATSAPP_HABILITADO === "si" : i.canal === "sri" ? process.env.SRI_TRANSMISION_HABILITADA === "si" : false })),
  eventos: await q("select e.id, e.canal, e.id_evento, e.recibido_en, e.firma_valida, e.simulado, e.tipo, e.resultado, p.numero pedido from eventos_entrantes e left join pedidos p on p.id=e.pedido_id order by e.id desc limit 60"),
  mapeos: await q("select m.*, p.nombre producto, t.nombre tamano, x.nombre extra from mapeos_externos m left join productos p on p.id=m.producto_id left join tamanos t on t.id=m.tamano_id left join extras x on x.id=m.extra_id order by m.canal, m.codigo_externo"),
  conversaciones: await q(`select c.telefono, c.derivada_a_humano, c.motivo_derivacion, c.actualizado_en, c.estado->>'paso' paso,
      (select json_agg(m order by m.en) from (select direccion, texto, en, pedido_id from mensajes_whatsapp w where w.telefono=c.telefono order by en desc limit 40) m) mensajes
    from conversaciones_whatsapp c order by c.actualizado_en desc limit 30`),
}));

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "whatsapp_simular": {
      exigir(usuario, "canales.simular");
      const r = await procesarMensaje(String(b.telefono ?? ""), String(b.texto ?? ""), { imagen: Boolean(b.imagen), idMensaje: `sim-${randomUUID()}`, simulado: true });
      await transaccion((tx) => procesarCola(tx));
      return r;
    }
    case "whatsapp_responder": exigir(usuario, "canales.simular"); await responderHumano(String(b.telefono ?? ""), String(b.texto ?? ""), usuario.nombre); return { ok: true };
    case "whatsapp_derivacion": {
      exigir(usuario, "canales.simular");
      await transaccion(async (tx) => { await q("update conversaciones_whatsapp set derivada_a_humano=$2, motivo_derivacion=case when $2 then motivo_derivacion else null end where telefono=$1", [String(b.telefono), Boolean(b.derivada)], tx); await auditar(tx, usuario, "whatsapp.derivacion", "conversacion", String(b.telefono).slice(0, 6) + "…", { derivada: Boolean(b.derivada) }); });
      return { ok: true };
    }
    case "externo_simular": {
      exigir(usuario, "canales.simular");
      const canal = b.canal === "ubereats" ? "ubereats" : b.canal === "pedidosya" ? "pedidosya" : null;
      if (!canal) throw falla("VALIDACION", "Canal externo no válido.");
      const p = b.pedido as PedidoExterno;
      const r = await recibirPedidoExterno(canal, String(b.id_evento || `sim-${randomUUID()}`), p, { simulado: true, firmaValida: true });
      return r;
    }
    case "externo_manual": {
      // Contingencia: la plataforma funciona pero el adaptador no; caja transcribe el pedido con su identificador externo.
      exigir(usuario, "pedidos.gestionar");
      const canal = b.canal === "ubereats" ? "ubereats" : b.canal === "pedidosya" ? "pedidosya" : null;
      if (!canal) throw falla("VALIDACION", "Canal externo no válido.");
      return recibirPedidoExterno(canal, `manual-${canal}-${String((b.pedido as PedidoExterno)?.id_externo ?? "")}`, b.pedido as PedidoExterno, { simulado: false, firmaValida: false, actor: usuario, manual: true });
    }
    case "externo_cancelar": {
      exigir(usuario, "canales.simular");
      const canal = b.canal === "ubereats" ? "ubereats" : "pedidosya";
      return cancelacionExterna(canal, String(b.id_evento || `sim-cancel-${randomUUID()}`), { id_externo: String(b.id_externo ?? ""), local_externo: String(b.local_externo ?? ""), motivo: String(b.motivo ?? "Cancelado por el cliente") }, true);
    }
    case "mapeo": exigir(usuario, "canales.gestionar"); await guardarMapeo(usuario, { canal: b.canal as never, codigo_externo: String(b.codigo_externo ?? ""), producto_id: b.producto_id ? uuid(b.producto_id) : null, tamano_id: b.tamano_id ? uuid(b.tamano_id) : null, extra_id: b.extra_id ? uuid(b.extra_id) : null }); return { ok: true };
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
