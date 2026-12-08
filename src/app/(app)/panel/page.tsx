import { exigirPagina } from "@/server/pagina";
import { Tablero } from "./tablero";
export const metadata = { title: "Panel" };
export default async function Pagina() { await exigirPagina("/panel"); return <Tablero />; }
