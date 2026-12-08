import { exigirPagina } from "@/server/pagina";
import { Facturacion } from "./facturacion";
export const metadata = { title: "Facturación" };
export default async function Pagina() { await exigirPagina("/facturacion"); return <Facturacion />; }
