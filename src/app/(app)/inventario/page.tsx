import { exigirPagina } from "@/server/pagina";
import { Inventario } from "./inventario";
export const metadata = { title: "Inventario" };
export default async function Pagina() { await exigirPagina("/inventario"); return <Inventario />; }
