// Acceso a PostgreSQL con `pg`: SQL explícito para controlar bloqueos y transacciones.
// Toda operación que cambia más de una fila va dentro de `transaccion()`.
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { ErrorDominio } from "./errores";

const g = globalThis as unknown as { __ahpPool?: Pool };

export function pool(): Pool {
  if (!g.__ahpPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta DATABASE_URL (ver .env.example).");
    g.__ahpPool = new Pool({ connectionString: url, max: Number(process.env.AHP_POOL_MAX ?? 10), statement_timeout: 15_000 });
  }
  return g.__ahpPool;
}

export async function cerrarPool() {
  if (g.__ahpPool) { await g.__ahpPool.end(); g.__ahpPool = undefined; }
}

export type Tx = Pick<PoolClient, "query">;

export async function q<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = [], c: Tx = pool()): Promise<T[]> {
  const r = await c.query<T>(sql, params);
  return r.rows;
}
export async function q1<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = [], c: Tx = pool()): Promise<T | null> {
  const r = await c.query<T>(sql, params);
  return r.rows[0] ?? null;
}

/**
 * Ejecuta fn en una transacción. Reintenta ante conflictos de serialización / bloqueo mutuo (40001, 40P01),
 * que PostgreSQL resuelve abortando una de las transacciones concurrentes.
 */
export async function transaccion<T>(fn: (tx: PoolClient) => Promise<T>, intentos = 3): Promise<T> {
  for (let i = 1; ; i++) {
    const c = await pool().connect();
    try {
      await c.query("begin");
      const r = await fn(c);
      await c.query("commit");
      return r;
    } catch (e) {
      await c.query("rollback").catch(() => {});
      const code = (e as { code?: string }).code;
      if ((code === "40001" || code === "40P01") && i < intentos) continue;
      // Dos envíos SIMULTÁNEOS con la misma clave de idempotencia (doble toque, reintento de red): el segundo choca con la
      // restricción única. Se reintenta: la búsqueda previa por clave encuentra ahora el registro y devuelve el original.
      if (code === "23505" && /clave_idempotencia/.test((e as { constraint?: string }).constraint ?? "") && i < intentos) continue;
      throw traducirError(e);
    } finally {
      c.release();
    }
  }
}

/** Convierte violaciones de restricciones conocidas en errores de dominio legibles. */
export function traducirError(e: unknown): unknown {
  if (e instanceof ErrorDominio) return e;
  const err = e as { code?: string; constraint?: string };
  const mensajes: Record<string, string> = {
    stock_no_negativo: "La operación dejaría el inventario en negativo.",
    reservado_valido: "No hay existencias suficientes para reservar.",
    pedidos_externos_unicos: "Ese pedido externo ya está registrado (canal, local e identificador).",
    pagos_referencia_unica: "Esa referencia bancaria ya fue usada para confirmar otro pago.",
    comandas_pedido_id_key: "El pedido ya tiene su comanda emitida.",
    un_turno_abierto: "Ya hay un turno de caja abierto.",
    una_factura_por_pedido: "El pedido ya tiene una factura vigente.",
    pedidos_clave_idempotencia_key: "Solicitud repetida.",
    mesa_servir: "Para servir en el local se requiere mesa o referencia de servicio.",
    domicilio_direccion: "Un pedido a domicilio requiere dirección de entrega.",
    liquidacion_pedidos_pedido_id_key: "Un pedido ya fue incluido en otra liquidación.",
    devolucion_excede_vendido: "Se devolverían más unidades de las vendidas en esa línea.",
    reembolso_excede_pago: "El reembolso supera lo que se cobró con ese pago.",
    reembolso_pago_no_confirmado: "Solo se reembolsa un pago confirmado.",
    devoluciones_clave_idempotencia_key: "Solicitud repetida.",
    revision_cocina_valida: "Versión de cocina no válida.",
  };
  if (err?.constraint && mensajes[err.constraint]) return new ErrorDominio("CONFLICTO", mensajes[err.constraint], { restriccion: err.constraint });
  if (err?.code === "23505") return new ErrorDominio("CONFLICTO", "Registro duplicado.", { restriccion: err.constraint });
  if (err?.code === "23514") return new ErrorDominio("VALIDACION", "Datos fuera de las reglas permitidas.", { restriccion: err.constraint });
  return e;
}
