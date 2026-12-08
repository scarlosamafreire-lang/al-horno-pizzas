import { exigirPagina } from "@/server/pagina";
import { Compras } from "./compras";
export const metadata = { title: "Compras" };
export default async function Pagina() { await exigirPagina("/compras"); return <Compras />; }
