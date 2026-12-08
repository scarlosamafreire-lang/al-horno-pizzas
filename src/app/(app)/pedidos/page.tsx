import { exigirPagina } from "@/server/pagina";
import { Pedidos } from "./pedidos";
export const metadata = { title: "Pedidos" };
export default async function Pagina() { await exigirPagina("/pedidos"); return <Pedidos />; }
