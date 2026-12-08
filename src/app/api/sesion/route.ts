import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { iniciarSesion, cerrarSesion, DURACION_SESION_HORAS } from "@/server/seguridad/sesiones";
import { COOKIE_SESION, ipCliente, respuestaError, sesionActual } from "@/server/http";
import { falla } from "@/server/errores";
import { MATRIZ } from "@/server/seguridad/permisos";

export async function POST(req: Request) {
  try {
    if (req.headers.get("x-ahp") !== "1") throw falla("PROHIBIDO", "Solicitud rechazada.");
    const b = await req.json().catch(() => ({}));
    if (typeof b.email !== "string" || typeof b.clave !== "string" || b.email.length > 200 || b.clave.length > 200) throw falla("VALIDACION", "Correo y contraseña requeridos.");
    const h = await headers();
    const r = await iniciarSesion(b.email, b.clave, await ipCliente(), h.get("user-agent"));
    (await cookies()).set(COOKIE_SESION, r.token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DURACION_SESION_HORAS * 3600 });
    return NextResponse.json({ usuario: r.usuario });
  } catch (e) { return respuestaError(e); }
}

export async function GET() {
  const u = await sesionActual();
  if (!u) return NextResponse.json({ usuario: null }, { status: 401 });
  return NextResponse.json({ usuario: { id: u.usuarioId, nombre: u.nombre, rol: u.rol, email: u.email, debeCambiarClave: u.debeCambiarClave, permisos: MATRIZ[u.rol] } });
}

export async function DELETE(req: Request) {
  if (req.headers.get("x-ahp") !== "1") return NextResponse.json({ error: "Solicitud rechazada." }, { status: 403 });
  const c = await cookies();
  const t = c.get(COOKIE_SESION)?.value;
  if (t) await cerrarSesion(t);
  c.delete(COOKIE_SESION);
  return NextResponse.json({ ok: true });
}
