import { exigirPagina } from "@/server/pagina";
import { Despacho } from "./despacho";
export const metadata = { title: "Despacho" };
export default async function Pagina() { await exigirPagina("/despacho"); return <Despacho />; }
