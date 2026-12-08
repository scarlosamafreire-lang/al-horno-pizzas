import { exigirPagina } from "@/server/pagina";
import { Caja } from "./caja";
export const metadata = { title: "Caja" };
export default async function Pagina() { await exigirPagina("/caja"); return <Caja />; }
