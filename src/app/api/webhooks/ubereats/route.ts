// Webhook de Uber Eats. DESACTIVADO (423) mientras UBEREATS_HABILITADO≠"si". Valida X-Uber-Signature.
// El adaptador real debe obtener el detalle con GET /eats/order/{id} (pendiente de credenciales): hoy solo
// acepta la carga interna normalizada para pruebas de contrato.
import { NextResponse } from "next/server";
import { validarFirmaUber, recibirPedidoExterno, cancelacionExterna, habilitado, type PedidoExterno } from "@/server/canales/marketplaces";
import { limitar } from "@/server/seguridad/sesiones";
import { respuestaError, ipCliente } from "@/server/http";

export async function POST(req: Request) {
  try {
    if (!habilitado("ubereats")) return NextResponse.json({ error: "Integración desactivada" }, { status: 423 });
    await limitar(`wh:ubereats:${await ipCliente()}`, 600, 60);
    const cuerpo = await req.text();
    if (cuerpo.length > 200_000) return NextResponse.json({ error: "Demasiado grande" }, { status: 413 });
    if (!validarFirmaUber(cuerpo, req.headers.get("x-uber-signature"), process.env.UBEREATS_CLIENT_SECRET ?? "")) return NextResponse.json({ error: "Firma no válida" }, { status: 401 });
    const d = JSON.parse(cuerpo) as { event_id: string; event_type: string; pedido?: PedidoExterno; cancelacion?: { id_externo: string; local_externo: string; motivo: string } };
    if (d.event_type === "orders.cancel" && d.cancelacion) return NextResponse.json(await cancelacionExterna("ubereats", d.event_id, d.cancelacion, false));
    if (!d.pedido) return NextResponse.json({ error: "Detalle de pedido ausente (adaptador real pendiente)" }, { status: 422 });
    const r = await recibirPedidoExterno("ubereats", d.event_id, d.pedido, { simulado: false, firmaValida: true });
    return NextResponse.json({ ok: true, duplicado: r.duplicado });
  } catch (e) { return respuestaError(e); }
}
