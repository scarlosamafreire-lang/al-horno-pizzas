import { exigirPagina } from "@/server/pagina";
import { Cocina } from "./cocina";
export const metadata = { title: "Cocina" };
export default async function Pagina() { await exigirPagina("/cocina"); return <Cocina />; }
