import { q, type Tx } from "./db";
import type { Actor } from "./seguridad/permisos";

/** Registro inmutable (trigger en la base impide UPDATE/DELETE). */
export async function auditar(tx: Tx, actor: Actor, accion: string, entidad: string, entidadId: string | null, datos: Record<string, unknown> = {}) {
  await q(
    "insert into bitacora(usuario_id, actor, accion, entidad, entidad_id, datos, ip) values ($1,$2,$3,$4,$5,$6,$7)",
    [actor.usuarioId, `${actor.tipo}:${actor.nombre}`, accion, entidad, entidadId, JSON.stringify(datos), actor.ip ?? null],
    tx,
  );
}
