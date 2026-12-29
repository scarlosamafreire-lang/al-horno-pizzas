import { ruta, param } from "@/server/http";
import { listaPedidos } from "@/server/consultas";
import { crearPedido, type EntradaPedido } from "@/server/pedidos";
import { transaccion } from "@/server/db";
import { procesarCola } from "@/server/impresion";
import { vencerReservas } from "@/server/pedidos";
import { SISTEMA } from "@/server/seguridad/permisos";

export const GET = ruta(["pedidos.ver", "cocina.operar", "despacho.operar"], async ({ req }) => {
  await transaccion((tx) => vencerReservas(tx, SISTEMA));
  return { pedidos: await listaPedidos({ vista: (param(req, "vista") as never) ?? "activos", estado: param(req, "estado"), canal: param(req, "canal"), modalidad: param(req, "modalidad"), buscar: param(req, "buscar") }) };
});

export const POST = ruta<EntradaPedido>(["pos.vender", "pedidos.gestionar"], async ({ usuario, cuerpo }) => {
  const r = await transaccion((tx) => crearPedido(tx, usuario, {
    canal: cuerpo.canal, modalidad: cuerpo.modalidad, items: cuerpo.items, cliente_id: cuerpo.cliente_id, nombre_cliente: cuerpo.nombre_cliente, mesa: cuerpo.mesa,
    direccion_entrega: cuerpo.direccion_entrega, referencia_entrega: cuerpo.referencia_entrega, referencia_retiro: cuerpo.referencia_retiro, hora_pactada: cuerpo.hora_pactada, notas: cuerpo.notas,
    promocion_codigo: cuerpo.promocion_codigo, descuento_manual_centavos: cuerpo.descuento_manual_centavos, local_externo: cuerpo.local_externo, id_externo: cuerpo.id_externo,
    ingreso_manual: cuerpo.ingreso_manual, externo: cuerpo.externo, enviar_a_cocina: cuerpo.enviar_a_cocina, clave_idempotencia: cuerpo.clave_idempotencia, envio_centavos: cuerpo.envio_centavos,
  }));
  await transaccion((tx) => procesarCola(tx));
  return r;
});
