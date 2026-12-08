import { exigirPagina } from "@/server/pagina";
import { Pos } from "./pos";
export const metadata = { title: "Vender" };
export default async function Pagina() { await exigirPagina("/pos"); return <Pos />; }
