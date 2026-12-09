import { exigirPagina } from "@/server/pagina";
import { Reportes } from "./reportes";
export const metadata = { title: "Reportes" };
export default async function Pagina() { await exigirPagina("/reportes"); return <Reportes />; }
