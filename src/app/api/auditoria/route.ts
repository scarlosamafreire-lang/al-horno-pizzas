import { ruta, param } from "@/server/http";
import { q } from "@/server/db";
export const GET = ruta("auditoria.ver", async ({ req }) => {
  const accion = param(req, "accion");
  return { registros: await q(`select b.id, b.en, b.actor, b.accion, b.entidad, b.entidad_id, b.datos, b.ip from bitacora b ${accion ? "where b.accion like $1" : ""} order by b.id desc limit 300`, accion ? [`${accion.replace(/[%_]/g, "")}%`] : []) };
});
