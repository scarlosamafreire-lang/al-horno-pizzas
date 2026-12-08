import { exigirPagina } from "@/server/pagina";
import { Auditoria } from "./auditoria";
export const metadata = { title: "Auditoría" };
export default async function Pagina() { await exigirPagina("/auditoria"); return <Auditoria />; }
