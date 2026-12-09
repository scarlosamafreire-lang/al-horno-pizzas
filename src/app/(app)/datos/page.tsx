import { exigirPagina } from "@/server/pagina";
import { Datos } from "./datos";
export const metadata = { title: "Carga de datos" };
export default async function Pagina() { await exigirPagina("/datos"); return <Datos />; }
