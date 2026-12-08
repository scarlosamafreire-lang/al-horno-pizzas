// Validación de acceso a PÁGINAS en el servidor (además de cada ruta API).
import "server-only";
import { redirect } from "next/navigation";
import { sesionActual } from "./http";
import { puede } from "./seguridad/permisos";
import { SECCIONES } from "@/lib/navegacion";

export async function exigirPagina(ruta: string) {
  const u = await sesionActual({ actividad: true });
  if (!u) redirect("/ingresar");
  if (u.debeCambiarClave) redirect("/cambiar-clave");
  const s = SECCIONES.find((x) => x.ruta === ruta);
  if (!s || !s.permisos.some((p) => puede(u, p))) redirect("/sin-acceso");
  return u;
}
