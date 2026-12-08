import { exigirReautenticacion } from "@/server/seguridad/sesiones";
import { ruta, uuid } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { crearUsuario, actualizarUsuario, restablecerClave } from "@/server/usuarios";

export const GET = ruta("usuarios.gestionar", async () => ({
  usuarios: await q("select id, email, nombre, rol, activo, debe_cambiar_clave, delegado_recetas, bloqueado_hasta, creado_en, (select max(ultimo_uso) from sesiones s where s.usuario_id=u.id) ultimo_acceso from usuarios u order by activo desc, rol, nombre"),
}));

export const POST = ruta("usuarios.gestionar", async ({ usuario, cuerpo: b }) => {
  exigirReautenticacion(usuario, "cambiar usuarios y permisos");
  switch (b.accion) {
    case "crear": return { id: await transaccion((tx) => crearUsuario(tx, usuario, { email: String(b.email ?? ""), nombre: String(b.nombre ?? ""), rol: b.rol as never, clave_temporal: String(b.clave_temporal ?? "") })) };
    case "actualizar": await transaccion((tx) => actualizarUsuario(tx, usuario, uuid(b.id), { rol: b.rol as never, activo: typeof b.activo === "boolean" ? b.activo : undefined, delegado_recetas: typeof b.delegado_recetas === "boolean" ? b.delegado_recetas : undefined })); return { ok: true };
    case "restablecer": await transaccion((tx) => restablecerClave(tx, usuario, uuid(b.id), String(b.clave_temporal ?? ""))); return { ok: true };
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
