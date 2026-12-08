import { ruta, uuid } from "@/server/http";
import { q1 } from "@/server/db";
import { falla } from "@/server/errores";

export const GET = ruta(["facturacion.emitir", "finanzas.ver"], async ({ req }) => {
  const id = uuid(new URL(req.url).pathname.split("/")[3]);
  const c = await q1<{ xml_firmado: string; clave_acceso: string }>("select xml_firmado, clave_acceso from comprobantes where id=$1", [id]);
  if (!c) throw falla("NO_ENCONTRADO", "Comprobante no encontrado.");
  return new Response(c.xml_firmado, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${c.clave_acceso}.xml"`, "Cache-Control": "no-store" } });
});
