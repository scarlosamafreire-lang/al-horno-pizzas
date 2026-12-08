import { ruta, uuid } from "@/server/http";
import { modeloRide } from "@/server/fiscal/emision";
import { falla } from "@/server/errores";
import { renderRide } from "@/lib/sri/ride.js";

export const GET = ruta(["facturacion.emitir", "finanzas.ver"], async ({ req }) => {
  const id = uuid(new URL(req.url).pathname.split("/")[3]);
  const m = await modeloRide(id);
  if (!m) throw falla("NO_ENCONTRADO", "Comprobante no encontrado.");
  const pdf = renderRide(m.doc, m.auth) as Uint8Array;
  return new Response(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="RIDE-${m.doc.estab}-${m.doc.ptoEmi}-${m.doc.secuencial}.pdf"`, "Cache-Control": "no-store" } });
});
