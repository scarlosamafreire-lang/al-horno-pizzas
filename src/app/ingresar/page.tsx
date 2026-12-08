import { redirect } from "next/navigation";
import { sesionActual } from "@/server/http";
import { Ingreso } from "./ingreso";
import { accesosDemoVisibles } from "@/lib/ambiente";

export const metadata = { title: "Ingresar" };
export const dynamic = "force-dynamic";

export default async function Pagina() {
  if (await sesionActual()) redirect("/");
  // Accesos rápidos a cuentas ficticias: SOLO en el equipo del desarrollador (AHP_AMBIENTE=local y AHP_ACCESOS_DEMO=si).
  // Nunca en producción ni en la previsualización privada, que usa contraseñas propias entregadas por canal privado.
  const demo = accesosDemoVisibles();
  return <Ingreso demo={demo} />;
}
