// Seguimiento público del Tracker: sin sesión, limitado por IP, sin datos personales.
import { NextResponse } from "next/server";
import { seguimientoPublico } from "@/server/tracker";
import { limitar } from "@/server/seguridad/sesiones";
import { ipCliente, respuestaError } from "@/server/http";

export async function GET(req: Request) {
  try {
    await limitar(`tracker:${await ipCliente()}`, 120, 60);
    const token = new URL(req.url).pathname.split("/")[3] ?? "";
    const s = await seguimientoPublico(token);
    if (!s) return NextResponse.json({ error: "Enlace no válido o vencido." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json(s, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  } catch (e) { return respuestaError(e); }
}
