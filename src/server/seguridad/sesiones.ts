// Sesiones en base de datos: el navegador guarda un token aleatorio de 32 bytes en una cookie HttpOnly;
// la base solo guarda su SHA-256. Revocar (cerrar sesión, desactivar usuario, cambiar clave) es inmediato.
import { createHash, randomBytes } from "node:crypto";
import { q, q1, transaccion } from "../db";
import { falla } from "../errores";
import { auditar } from "../auditoria";
import { verificarClave } from "./claves";
import type { Actor, Rol } from "./permisos";

export const DURACION_SESION_HORAS = 12;
const MAX_FALLIDOS = 5, BLOQUEO_MIN = 15, MAX_POR_IP_15MIN = 30;

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

type FilaUsuario = { id: string; email: string; nombre: string; rol: Rol; clave_hash: string; activo: boolean; sesion_version: number; intentos_fallidos: number; bloqueado_hasta: Date | null; debe_cambiar_clave: boolean; delegado_recetas: boolean };

export async function iniciarSesion(email: string, clave: string, ip: string | null, agente: string | null) {
  const correo = email.trim().toLowerCase();
  const porIp = await q1<{ n: string }>("select count(*) n from intentos_ingreso where ip = $1 and not exito and en > now() - interval '15 minutes'", [ip]);
  if (ip && Number(porIp?.n ?? 0) >= MAX_POR_IP_15MIN) throw falla("LIMITE", "Demasiados intentos desde esta conexión. Espera unos minutos.");
  const u = await q1<FilaUsuario>("select * from usuarios where email = $1", [correo]);
  // misma respuesta para usuario inexistente o clave incorrecta (no revelar cuentas)
  const ok = await verificarClave(clave, u?.clave_hash ?? "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAA");
  await q("insert into intentos_ingreso(email, ip, exito) values ($1,$2,$3)", [correo, ip, Boolean(ok && u?.activo)]);
  if (u?.bloqueado_hasta && u.bloqueado_hasta > new Date()) throw falla("LIMITE", "Cuenta bloqueada temporalmente por intentos fallidos.");
  if (!u || !ok || !u.activo) {
    if (u) await q(`update usuarios set intentos_fallidos = intentos_fallidos + 1,
      bloqueado_hasta = case when intentos_fallidos + 1 >= $2 then now() + ($3 || ' minutes')::interval else bloqueado_hasta end where id = $1`, [u.id, MAX_FALLIDOS, String(BLOQUEO_MIN)]);
    throw falla("NO_AUTENTICADO", "Correo o contraseña incorrectos.");
  }
  const token = randomBytes(32).toString("base64url");
  await transaccion(async (tx) => {
    await q("update usuarios set intentos_fallidos = 0, bloqueado_hasta = null where id = $1", [u.id], tx);
    await q(`insert into sesiones(id, usuario_id, sesion_version, expira_en, ip, agente) values ($1,$2,$3, now() + ($4 || ' hours')::interval, $5, $6)`,
      [hashToken(token), u.id, u.sesion_version, String(DURACION_SESION_HORAS), ip, agente?.slice(0, 200) ?? null], tx);
    await auditar(tx, { usuarioId: u.id, nombre: u.nombre, rol: u.rol, tipo: "usuario", ip }, "sesion.iniciar", "usuario", u.id);
  });
  return { token, usuario: { id: u.id, nombre: u.nombre, rol: u.rol, debeCambiarClave: u.debe_cambiar_clave } };
}

export type UsuarioSesion = Actor & { usuarioId: string; rol: Rol; email: string; debeCambiarClave: boolean; sesionId: string };

/** Valida el token de la cookie. null si no existe, expiró, fue revocada o el usuario ya no está activo. */
export async function validarSesion(token: string | undefined | null, ip: string | null = null): Promise<UsuarioSesion | null> {
  if (!token || token.length > 100) return null;
  const id = hashToken(token);
  const r = await q1<FilaUsuario & { sid: string; sv: number }>(
    `select u.*, s.id sid, s.sesion_version sv from sesiones s join usuarios u on u.id = s.usuario_id
     where s.id = $1 and s.revocada_en is null and s.expira_en > now()`, [id]);
  if (!r || !r.activo || r.sv !== r.sesion_version) return null;
  await q("update sesiones set ultimo_uso = now() where id = $1 and ultimo_uso < now() - interval '1 minute'", [id]);
  return { usuarioId: r.id, nombre: r.nombre, rol: r.rol, tipo: "usuario", email: r.email, debeCambiarClave: r.debe_cambiar_clave, delegadoRecetas: r.delegado_recetas, sesionId: id, ip };
}

export async function cerrarSesion(token: string) {
  await q("update sesiones set revocada_en = now() where id = $1 and revocada_en is null", [hashToken(token)]);
}

/** Límite genérico por clave (ventana fija), compartido entre procesos mediante la base. */
export async function limitar(clave: string, maximo: number, ventanaSeg: number) {
  const r = await q1<{ conteo: number }>(
    `insert into limites_solicitud(clave, ventana_inicio, conteo) values ($1, now(), 1)
     on conflict (clave) do update set
       conteo = case when limites_solicitud.ventana_inicio < now() - ($2 || ' seconds')::interval then 1 else limites_solicitud.conteo + 1 end,
       ventana_inicio = case when limites_solicitud.ventana_inicio < now() - ($2 || ' seconds')::interval then now() else limites_solicitud.ventana_inicio end
     returning conteo`, [clave, String(ventanaSeg)]);
  if ((r?.conteo ?? 0) > maximo) throw falla("LIMITE", "Demasiadas solicitudes. Intenta de nuevo en un momento.");
}
