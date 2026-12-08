import { exigirPagina } from "@/server/pagina";
import { Configuracion } from "./configuracion";
export const metadata = { title: "Configuración" };
export default async function Pagina() { await exigirPagina("/configuracion"); return <Configuracion />; }
