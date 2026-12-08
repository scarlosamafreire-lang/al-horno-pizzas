import { exigirPagina } from "@/server/pagina";
import { TableroTracker } from "./tablero";
export const metadata = { title: "Tracker" };
export default async function Pagina() { await exigirPagina("/tracker"); return <TableroTracker />; }
