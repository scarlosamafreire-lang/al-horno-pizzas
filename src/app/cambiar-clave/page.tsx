import { redirect } from "next/navigation";
import { sesionActual } from "@/server/http";
import { CambioClave } from "./cambio";

export const dynamic = "force-dynamic";
export default async function Pagina() {
  const u = await sesionActual();
  if (!u) redirect("/ingresar");
  return <CambioClave obligatorio={u.debeCambiarClave} />;
}
