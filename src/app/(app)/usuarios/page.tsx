import { exigirPagina } from "@/server/pagina";
import { Usuarios } from "./usuarios";
export const metadata = { title: "Usuarios" };
export default async function Pagina() { await exigirPagina("/usuarios"); return <Usuarios />; }
