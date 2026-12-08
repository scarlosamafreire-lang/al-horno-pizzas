import { exigirPagina } from "@/server/pagina";
import { Canales } from "./canales";
export const metadata = { title: "Canales" };
export default async function Pagina() { await exigirPagina("/canales"); return <Canales />; }
