// Server-Sent Events: avisa a caja, cocina y despacho cuando cambia un pedido (pg_notify → LISTEN).
import { sesionActual } from "@/server/http";
import { suscribir } from "@/server/tiempo-real";
import { validarSesion } from "@/server/seguridad/sesiones";
import { COOKIE_SESION } from "@/server/http";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await sesionActual();
  if (!u) return new Response("No autenticado", { status: 401 });
  const token = (await cookies()).get(COOKIE_SESION)?.value;
  const enc = new TextEncoder();
  let cerrar = () => {};
  const flujo = new ReadableStream({
    start(c) {
      const enviar = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { cerrar(); } };
      enviar("retry: 3000\n\n");
      const quitar = suscribir((id) => enviar(`event: pedido\ndata: ${JSON.stringify({ id })}\n\n`));
      // latido como EVENTO (no comentario): el navegador lo ve y puede detectar una conexión muerta (src/lib/cliente.ts)
      const latido = setInterval(() => enviar("event: latido\ndata: 1\n\n"), 20_000);
      // Un flujo abierto NO sobrevive al cierre, bloqueo, vencimiento o revocación de la sesión:
      // se revalida periódicamente y se corta con un evento «sesion» para que la pantalla vuelva al ingreso.
      const revalidar = setInterval(async () => {
        if (!(await validarSesion(token).catch(() => null))) { enviar("event: sesion\ndata: {\"fin\":true}\n\n"); cerrar(); }
      }, Math.max(1, Number(process.env.AHP_SSE_REVALIDAR_SEG ?? 15)) * 1000);
      cerrar = () => { quitar(); clearInterval(latido); clearInterval(revalidar); try { c.close(); } catch { /* ya cerrado */ } };
      req.signal.addEventListener("abort", () => cerrar());
    },
    cancel() { cerrar(); },
  });
  return new Response(flujo, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
