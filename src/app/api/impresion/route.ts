import { simulacionPermitida } from "@/lib/ambiente";
import { ruta, uuid } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { reimprimir, resolverTrabajo, fijarEstadoSimulado, procesarCola } from "@/server/impresion";

export const GET = ruta("impresion.ver", async () => ({
  impresoras: await q(`select i.*, (select count(*) from trabajos_impresion t where t.impresora_id=i.id and t.estado='pendiente')::int pendientes,
      (select count(*) from trabajos_impresion t where t.impresora_id=i.id and t.estado in ('error','incierto'))::int problemas from impresoras i order by i.id`),
  trabajos: await q(`select t.id, t.impresora_id, t.tipo, t.es_copia, t.copia_numero, t.estado, t.intentos, t.ultimo_error, t.motivo_copia, t.creado_en, t.impreso_en, t.contenido, p.numero pedido, u.nombre autorizado
      from trabajos_impresion t left join pedidos p on p.id=t.pedido_id left join usuarios u on u.id=t.autorizado_por order by t.creado_en desc limit 120`),
}));

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  let r: unknown = { ok: true };
  switch (b.accion) {
    case "reimprimir": r = await transaccion((tx) => reimprimir(tx, usuario, uuid(b.id), String(b.motivo ?? ""))); break;
    case "confirmar_impreso": case "reintentar": case "cancelar": await transaccion((tx) => resolverTrabajo(tx, usuario, uuid(b.id), b.accion as never)); break;
    case "estado_simulado":
      if (!simulacionPermitida()) throw falla("DESACTIVADO", "El simulador de impresoras no existe en producción.");
      await transaccion((tx) => fijarEstadoSimulado(tx, usuario, String(b.impresora) === "caja" ? "caja" : "cocina", String(b.estado))); break;
    case "procesar": break;
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
  const cola = await transaccion((tx) => procesarCola(tx));
  return { ...(r as object), cola };
});
