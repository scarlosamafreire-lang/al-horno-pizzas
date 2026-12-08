import { exigirPagina } from "@/server/pagina";
import { Menu } from "./menu";
export const metadata = { title: "Menú" };
export default async function Pagina() { await exigirPagina("/menu"); return <Menu />; }
