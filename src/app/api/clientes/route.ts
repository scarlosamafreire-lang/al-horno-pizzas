import { ruta, uuid, param } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { guardarCliente, clientesConMetricas, historialCliente, contarSegmento, crearCampana, guardarPromocion, SEGMENTOS } from "@/server/crm";

export const GET = ruta("clientes.ver", async ({ req }) => {
  const historial = param(req, "historial");
  if (historial) return historialCliente(uuid(historial));
  const texto = param(req, "q") ?? "";
  if (param(req, "solo") === "lista") return { clientes: await clientesConMetricas(undefined, texto) };
  const segmentos = await Promise.all((Object.keys(SEGMENTOS) as (keyof typeof SEGMENTOS)[]).map(async (k) => ({ clave: k, descripcion: SEGMENTOS[k], clientes: await contarSegmento(k) })));
  return { clientes: await clientesConMetricas(undefined, texto), segmentos, promociones: await q("select * from promociones order by inicia_en desc, codigo"), campanas: await q("select c.*, u.nombre autor from campanas c left join usuarios u on u.id=c.creado_por order by c.creado_en desc") };
});

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "cliente": return { id: await transaccion((tx) => guardarCliente(tx, usuario, { ...(b as object), id: b.id ? uuid(b.id) : undefined } as never)) };
    case "promocion": return { id: await transaccion((tx) => guardarPromocion(tx, usuario, b as never)) };
    case "campana": return transaccion((tx) => crearCampana(tx, usuario, b as never));
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
