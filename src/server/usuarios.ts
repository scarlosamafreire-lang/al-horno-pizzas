import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { hashearClave, problemaDeClave, verificarClave } from "./seguridad/claves";
import { ROLES, type Actor, type Rol } from "./seguridad/permisos";

export async function crearUsuario(tx: Tx, actor: Actor, d: { email: string; nombre: string; rol: Rol; clave_temporal: string }) {
  exigir(actor, "usuarios.gestionar");
  const email = d.email?.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? "")) throw falla("VALIDACION", "Correo no válido.");
  if (!ROLES.includes(d.rol)) throw falla("VALIDACION", "Rol no válido.");
  if (d.rol === "propietaria" && actor.rol !== "propietaria") throw falla("PROHIBIDO", "Solo la propietaria crea otra cuenta de propietaria.");
  const p = problemaDeClave(d.clave_temporal ?? ""); if (p) throw falla("VALIDACION", p);
  const r = await q1<{ id: string }>("insert into usuarios(email, nombre, rol, clave_hash, debe_cambiar_clave) values ($1,$2,$3,$4,true) returning id", [email, d.nombre.trim().slice(0, 120), d.rol, await hashearClave(d.clave_temporal)], tx);
  await auditar(tx, actor, "usuarios.crear", "usuario", r!.id, { email, rol: d.rol });
  return r!.id;
}

export async function actualizarUsuario(tx: Tx, actor: Actor, id: string, d: { rol?: Rol; activo?: boolean; delegado_recetas?: boolean }) {
  exigir(actor, "usuarios.gestionar");
  if (id === actor.usuarioId && (d.activo === false || (d.rol && d.rol !== actor.rol))) throw falla("VALIDACION", "No puedes desactivarte ni cambiar tu propio rol.");
  const u = await q1<{ rol: Rol }>("select rol from usuarios where id=$1 for update", [id], tx);
  if (!u) throw falla("NO_ENCONTRADO", "Usuario no encontrado.");
  if (d.rol && !ROLES.includes(d.rol)) throw falla("VALIDACION", "Rol no válido.");
  if (d.delegado_recetas && (d.rol ?? u.rol) !== "administracion") throw falla("VALIDACION", "Solo una cuenta de administración puede ser delegada de recetas.");
  // cualquier cambio de permisos revoca las sesiones abiertas
  await q(`update usuarios set rol=coalesce($2, rol), activo=coalesce($3, activo), delegado_recetas=coalesce($4, delegado_recetas), sesion_version=sesion_version+1, actualizado_en=now() where id=$1`,
    [id, d.rol ?? null, d.activo ?? null, d.delegado_recetas ?? null], tx);
  await auditar(tx, actor, "usuarios.actualizar", "usuario", id, d);
}

export async function restablecerClave(tx: Tx, actor: Actor, id: string, temporal: string) {
  exigir(actor, "usuarios.gestionar");
  const p = problemaDeClave(temporal ?? ""); if (p) throw falla("VALIDACION", p);
  await q("update usuarios set clave_hash=$2, debe_cambiar_clave=true, sesion_version=sesion_version+1, intentos_fallidos=0, bloqueado_hasta=null where id=$1", [id, await hashearClave(temporal)], tx);
  await auditar(tx, actor, "usuarios.restablecer_clave", "usuario", id);
}

export async function cambiarMiClave(tx: Tx, actor: Actor, actual: string, nueva: string) {
  const u = await q1<{ clave_hash: string }>("select clave_hash from usuarios where id=$1", [actor.usuarioId], tx);
  if (!u || !(await verificarClave(actual, u.clave_hash))) throw falla("VALIDACION", "La contraseña actual no es correcta.");
  const p = problemaDeClave(nueva); if (p) throw falla("VALIDACION", p);
  if (actual === nueva) throw falla("VALIDACION", "La nueva contraseña debe ser distinta.");
  await q("update usuarios set clave_hash=$2, debe_cambiar_clave=false, sesion_version=sesion_version+1 where id=$1", [actor.usuarioId, await hashearClave(nueva)], tx);
  await auditar(tx, actor, "usuarios.cambiar_clave", "usuario", actor.usuarioId);
}
