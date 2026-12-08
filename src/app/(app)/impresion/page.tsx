import { exigirPagina } from "@/server/pagina";
import { Impresion } from "./impresion";
export const metadata = { title: "Impresoras" };
export default async function Pagina() { await exigirPagina("/impresion"); return <Impresion />; }
