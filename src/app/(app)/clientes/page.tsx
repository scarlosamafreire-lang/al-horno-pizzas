import { exigirPagina } from "@/server/pagina";
import { Clientes } from "./clientes";
export const metadata = { title: "Clientes" };
export default async function Pagina() { await exigirPagina("/clientes"); return <Clientes />; }
