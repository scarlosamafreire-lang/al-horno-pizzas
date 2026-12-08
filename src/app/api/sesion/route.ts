import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { iniciarSesion, cerrarSesion, reautenticar, DURACION_SESION_HORAS, minutosInactividad, MINUTOS_REAUTENTICACION } from "@/server/seguridad/sesiones";
import { COOKIE_SESION, ipCliente, respuestaError, sesionActual } from "@/server/http";
import { falla } from "@/server/errores";
import { MATRIZ } from "@/server/seguridad/permisos";

const opcionesCookie = () => ({ httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: DURACION_SESION_HORAS * 3600 });

function verificarOrigen(req: Request) {
  if (req.headers.get("x-ahp") !== "1") throw falla("PROHIBIDO", "Solicitud rechazada.");
  const o = req.headers.get("origin"), h = req.headers.get("host");
  if (o && h && new URL(o).host !== h) throw falla("PROHIBIDO", "Origen no permitido.");
}

/** POST sin `accion`: ingresar. Con `accion`: bloquear | reautenticar | actividad. */
export async function POST(req: Request) {
  try {
    verificarOrigen(req);
    const b = await req.json().catch(() => ({}));
    const c = await cookies();
    if (b.accion === "bloquear") {
      // bloqueo rápido: la sesión se revoca en el servidor (no solo se oculta la pantalla)
      const t = c.get(COOKIE_SESION)?.value;
      if (t) await cerrarSesion(t, "bloqueo");
      c.delete(COOKIE_SESION);
      return NextResponse.json({ ok: true });
    }
    if (b.accion === "reautenticar" || b.accion === "actividad") {
      const u = await sesionActual({ actividad: true });
      if (!u) throw falla("NO_AUTENTICADO", "Tu sesión terminó. Vuelve a ingresar.");
      if (b.accion === "reautenticar") {
        if (typeof b.clave !== "string" || b.clave.length > 200) throw falla("VALIDACION", "Contraseña requerida.");
        await reautenticar(u, b.clave, await ipCliente());
      }
      return NextResponse.json({ ok: true });
    }
    if (typeof b.email !== "string" || typeof b.clave !== "string" || b.email.length > 200 || b.clave.length > 200) throw falla("VALIDACION", "Correo y contraseña requeridos.");
    const h = await headers();
    const r = await iniciarSesion(b.email, b.clave, await ipCliente(), h.get("user-agent"));
    // cambio de usuario en un dispositivo compartido: la sesión anterior queda revocada
    const anterior = c.get(COOKIE_SESION)?.value;
    if (anterior) await cerrarSesion(anterior, "cambio_usuario");
    c.set(COOKIE_SESION, r.token, opcionesCookie());
    return NextResponse.json({ usuario: r.usuario });
  } catch (e) { return respuestaError(e); }
}

export async function GET() {
  const u = await sesionActual();
  if (!u) return NextResponse.json({ usuario: null }, { status: 401 });
  return NextResponse.json({ usuario: { id: u.usuarioId, nombre: u.nombre, rol: u.rol, email: u.email, debeCambiarClave: u.debeCambiarClave, permisos: MATRIZ[u.rol] },
    politica: { inactividad_min: minutosInactividad(u.rol), reautenticacion_min: MINUTOS_REAUTENTICACION } });
}

export async function DELETE(req: Request) {
  try {
    verificarOrigen(req);
    const c = await cookies();
    const t = c.get(COOKIE_SESION)?.value;
    if (t) await cerrarSesion(t, "salida");
    c.delete(COOKIE_SESION);
    return NextResponse.json({ ok: true });
  } catch (e) { return respuestaError(e); }
}
