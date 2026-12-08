// Webhook de WhatsApp Business Platform (Meta). DESACTIVADO (423) mientras WHATSAPP_HABILITADO≠"si".
// Verifica X-Hub-Signature-256 (HMAC-SHA256 del cuerpo con el App Secret) antes de procesar.
import { NextResponse } from "next/server";
import { procesarMensaje, validarFirmaMeta } from "@/server/canales/whatsapp";
import { limitar } from "@/server/seguridad/sesiones";
import { respuestaError, ipCliente } from "@/server/http";

const activo = () => process.env.WHATSAPP_HABILITADO === "si";

export async function GET(req: Request) {
  if (!activo()) return NextResponse.json({ error: "Integración desactivada" }, { status: 423 });
  const u = new URL(req.url);
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === token) return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return NextResponse.json({ error: "Verificación fallida" }, { status: 403 });
}

export async function POST(req: Request) {
  try {
    if (!activo()) return NextResponse.json({ error: "Integración desactivada" }, { status: 423 });
    await limitar(`wh:whatsapp:${await ipCliente()}`, 600, 60);
    const cuerpo = await req.text();
    if (cuerpo.length > 200_000) return NextResponse.json({ error: "Demasiado grande" }, { status: 413 });
    if (!validarFirmaMeta(cuerpo, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET ?? "")) return NextResponse.json({ error: "Firma no válida" }, { status: 401 });
    const datos = JSON.parse(cuerpo) as { entry?: { changes?: { value?: { messages?: { from: string; id: string; type: string; text?: { body?: string }; image?: unknown }[] } }[] }[] };
    for (const e of datos.entry ?? []) for (const c of e.changes ?? []) for (const m of c.value?.messages ?? []) {
      await procesarMensaje(`+${m.from.replace(/\D/g, "")}`, m.text?.body ?? "", { imagen: m.type === "image", idMensaje: m.id, simulado: false });
    }
    return NextResponse.json({ ok: true });
  } catch (e) { return respuestaError(e); }
}
