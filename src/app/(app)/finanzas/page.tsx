import { exigirPagina } from "@/server/pagina";
import { Finanzas } from "./finanzas";
export const metadata = { title: "Finanzas" };
export default async function Pagina() { await exigirPagina("/finanzas"); return <Finanzas />; }
