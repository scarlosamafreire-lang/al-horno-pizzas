import { redirect } from "next/navigation";
import { sesionActual } from "@/server/http";
import { Ingreso } from "./ingreso";

export const metadata = { title: "Ingresar" };
export const dynamic = "force-dynamic";

export default async function Pagina() {
  if (await sesionActual()) redirect("/");
  // Cuentas ficticias visibles SOLO fuera de producción, para la vista previa privada.
  const demo = process.env.NODE_ENV !== "production";
  return <Ingreso demo={demo} />;
}
