import { exigirPagina } from "@/server/pagina";
import { Recetas } from "./recetas";
export const metadata = { title: "Recetas" };
export default async function Pagina() { await exigirPagina("/recetas"); return <Recetas />; }
