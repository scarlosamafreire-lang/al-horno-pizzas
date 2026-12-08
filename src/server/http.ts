// Envoltorio común de las rutas API: sesión obligatoria, permiso por ruta, protección CSRF (cabecera propia +
// Origin del mismo sitio en métodos que modifican), límite de solicitudes y errores sin filtrar detalles internos.
import "server-only";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { ErrorDominio, estadoHttp, falla } from "./errores";
import { validarSesion, limitar, type UsuarioSesion } from "./seguridad/sesiones";
import { puede, type Permiso } from "./seguridad/permisos";
import { ipDesdeCabeceras } from "./seguridad/ip";

export const COOKIE_SESION = process.env.NODE_ENV === "production" ? "__Host-ahp_sesion" : "ahp_sesion";

export async function ipCliente() {
  return ipDesdeCabeceras((await headers()).get("x-forwarded-for"));
}

/** `actividad`: la solicitud la originó una acción del usuario (no un refresco automático). */
export async function sesionActual({ actividad = false } = {}): Promise<UsuarioSesion | null> {
  const c = await cookies();
  return validarSesion(c.get(COOKIE_SESION)?.value, await ipCliente(), { actividad });
}

async function verificarOrigen(req: Request) {
  if (["GET", "HEAD"].includes(req.method)) return;
  if (req.headers.get("x-ahp") !== "1") throw falla("PROHIBIDO", "Solicitud rechazada (falta cabecera de la aplicación).");
  const origen = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origen && host && new URL(origen).host !== host) throw falla("PROHIBIDO", "Origen no permitido.");
}

export function respuestaError(e: unknown) {
  if (e instanceof ErrorDominio) return NextResponse.json({ error: e.message, codigo: e.codigo, datos: e.datos ?? null }, { status: estadoHttp[e.codigo] });
  console.error("[ahp] error no controlado", e);
  return NextResponse.json({ error: "Error interno. Intenta de nuevo; si persiste, avisa a administración.", codigo: "INTERNO" }, { status: 500 });
}

type Manejador<T> = (ctx: { usuario: UsuarioSesion; req: Request; cuerpo: T }) => Promise<unknown>;

/** Ruta autenticada. `permiso` se valida aquí; los servicios vuelven a validar el suyo (defensa en profundidad). */
export function ruta<T = Record<string, unknown>>(permiso: Permiso | Permiso[] | null, fn: Manejador<T>) {
  return async (req: Request) => {
    try {
      await verificarOrigen(req);
      const usuario = await sesionActual({ actividad: !["GET", "HEAD"].includes(req.method) });
      if (!usuario) throw falla("NO_AUTENTICADO", "Tu sesión terminó. Vuelve a ingresar.");
      if (usuario.debeCambiarClave && !new URL(req.url).pathname.startsWith("/api/sesion")) throw falla("PROHIBIDO", "Debes cambiar tu contraseña temporal.");
      const lista = permiso == null ? [] : Array.isArray(permiso) ? permiso : [permiso];
      if (lista.length && !lista.some((p) => puede(usuario, p))) throw falla("PROHIBIDO", "Tu rol no tiene acceso a esta sección.");
      if (!["GET", "HEAD"].includes(req.method)) await limitar(`u:${usuario.usuarioId}`, 240, 60);
      let cuerpo = {} as T;
      if (!["GET", "HEAD", "DELETE"].includes(req.method)) {
        const texto = await req.text();
        if (texto.length > 600_000) throw falla("VALIDACION", "Solicitud demasiado grande.");
        try { cuerpo = texto ? JSON.parse(texto) : {}; } catch { throw falla("VALIDACION", "JSON no válido."); }
        if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) throw falla("VALIDACION", "Cuerpo no válido.");
      }
      const r = await fn({ usuario, req, cuerpo });
      if (r instanceof Response) return r;
      return NextResponse.json(r ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) { return respuestaError(e); }
  };
}

export const param = (req: Request, k: string) => new URL(req.url).searchParams.get(k);
export const texto = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : undefined);
export const entero = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; return Number.isFinite(n) ? Math.round(n) : NaN; };
export const uuid = (v: unknown) => { if (typeof v !== "string" || !/^[0-9a-f-]{36}$/i.test(v)) throw falla("VALIDACION", "Identificador no válido."); return v; };
