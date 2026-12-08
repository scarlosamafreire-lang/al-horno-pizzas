// Webhook de PedidosYa (Delivery Hero POS plugin). DESACTIVADO (423) mientras PEDIDOSYA_HABILITADO≠"si".
// Esquema de autenticación PROVISIONAL (Bearer) hasta recibir los apidocs oficiales bajo acuerdo.
import { NextResponse } from "next/server";
import { validarTokenPedidosYa, recibirPedidoExterno, cancelacionExterna, habilitado, type PedidoExterno } from "@/server/canales/marketplaces";
import { limitar } from "@/server/seguridad/sesiones";
import { respuestaError, ipCliente } from "@/server/http";

export async function POST(req: Request) {
  try {
    if (!habilitado("pedidosya")) return NextResponse.json({ error: "Integración desactivada" }, { status: 423 });
    await limitar(`wh:pedidosya:${await ipCliente()}`, 600, 60);
    if (!validarTokenPedidosYa(req.headers.get("authorization"), process.env.PEDIDOSYA_TOKEN_ENTRANTE ?? "")) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const cuerpo = await req.text();
    if (cuerpo.length > 200_000) return NextResponse.json({ error: "Demasiado grande" }, { status: 413 });
    const d = JSON.parse(cuerpo) as { id_evento: string; tipo: "pedido" | "cancelacion"; pedido?: PedidoExterno; cancelacion?: { id_externo: string; local_externo: string; motivo: string } };
    if (d.tipo === "cancelacion" && d.cancelacion) return NextResponse.json(await cancelacionExterna("pedidosya", d.id_evento, d.cancelacion, false));
    if (!d.pedido) return NextResponse.json({ error: "Pedido ausente" }, { status: 422 });
    const r = await recibirPedidoExterno("pedidosya", d.id_evento, d.pedido, { simulado: false, firmaValida: true });
    return NextResponse.json({ ok: true, duplicado: r.duplicado });
  } catch (e) { return respuestaError(e); }
}
