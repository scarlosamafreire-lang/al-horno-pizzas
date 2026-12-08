// Tiempo real: PostgreSQL LISTEN/NOTIFY → Server-Sent Events. Una sola conexión de escucha por proceso;
// si se cae, se reconecta. Los clientes además consultan periódicamente (respaldo ante desconexión).
import { Client } from "pg";

type Oyente = (pedidoId: string) => void;
const g = globalThis as unknown as { __ahpOyentes?: Set<Oyente>; __ahpEscucha?: Promise<void> | null };
g.__ahpOyentes ??= new Set();

async function conectar() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  c.on("notification", (n) => { for (const o of g.__ahpOyentes!) { try { o(n.payload ?? ""); } catch { /* oyente cerrado */ } } });
  c.on("error", () => { g.__ahpEscucha = null; setTimeout(() => { void asegurar(); }, 2000); });
  c.on("end", () => { g.__ahpEscucha = null; });
  await c.connect();
  await c.query("listen ahp_pedidos");
}
function asegurar() { g.__ahpEscucha ??= conectar().catch(() => { g.__ahpEscucha = null; }); return g.__ahpEscucha; }

export function suscribir(o: Oyente) {
  void asegurar();
  g.__ahpOyentes!.add(o);
  return () => g.__ahpOyentes!.delete(o);
}
