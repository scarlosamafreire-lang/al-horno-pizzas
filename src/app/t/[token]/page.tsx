// Al Horno Tracker (público). Enlace privado por pedido: sin sesión, sin datos personales, no indexable.
import { seguimientoPublico } from "@/server/tracker";
import { limitar } from "@/server/seguridad/sesiones";
import { ipCliente } from "@/server/http";
import { Seguimiento } from "./seguimiento";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tu pedido", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Pagina({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let datos = null;
  try { await limitar(`tracker:${await ipCliente()}`, 120, 60); datos = await seguimientoPublico(token); } catch { datos = null; }
  return <Seguimiento token={token} inicial={datos} />;
}
