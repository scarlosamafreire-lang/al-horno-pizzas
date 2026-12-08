import { redirect } from "next/navigation";
import { sesionActual } from "@/server/http";
import { INICIO_ROL } from "@/lib/navegacion";

export default async function Inicio() {
  const u = await sesionActual();
  redirect(u ? INICIO_ROL[u.rol] ?? "/pedidos" : "/ingresar");
}
