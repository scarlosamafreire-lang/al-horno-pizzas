import { redirect } from "next/navigation";
import { sesionActual } from "@/server/http";
import { puede, MATRIZ } from "@/server/seguridad/permisos";
import { SECCIONES } from "@/lib/navegacion";
import { Marco } from "@/components/marco";

export const dynamic = "force-dynamic";

export default async function DisenoApp({ children }: { children: React.ReactNode }) {
  const u = await sesionActual();
  if (!u) redirect("/ingresar");
  if (u.debeCambiarClave) redirect("/cambiar-clave");
  const secciones = SECCIONES.filter((s) => s.permisos.some((p) => puede(u, p))).map(({ ruta, titulo, grupo }) => ({ ruta, titulo, grupo }));
  return <Marco usuario={{ nombre: u.nombre, rol: u.rol, permisos: [...MATRIZ[u.rol]] }} secciones={secciones}>{children}</Marco>;
}
