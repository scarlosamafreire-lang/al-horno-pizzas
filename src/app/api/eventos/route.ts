// Server-Sent Events: avisa a caja, cocina y despacho cuando cambia un pedido (pg_notify → LISTEN).
import { sesionActual } from "@/server/http";
import { suscribir } from "@/server/tiempo-real";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await sesionActual();
  if (!u) return new Response("No autenticado", { status: 401 });
  const enc = new TextEncoder();
  let cerrar = () => {};
  const flujo = new ReadableStream({
    start(c) {
      const enviar = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { cerrar(); } };
      enviar("retry: 3000\n\n");
      const quitar = suscribir((id) => enviar(`event: pedido\ndata: ${JSON.stringify({ id })}\n\n`));
      const latido = setInterval(() => enviar(": latido\n\n"), 20_000);
      cerrar = () => { quitar(); clearInterval(latido); try { c.close(); } catch { /* ya cerrado */ } };
      req.signal.addEventListener("abort", () => cerrar());
    },
    cancel() { cerrar(); },
  });
  return new Response(flujo, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
