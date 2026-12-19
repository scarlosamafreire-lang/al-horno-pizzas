import { ruta } from "@/server/http";
import { catalogoConDisponibilidad, guardarProducto, ORDEN_CATEGORIAS } from "@/server/menu";
import { transaccion, q } from "@/server/db";
export const GET = ruta(["pos.vender", "menu.gestionar", "pedidos.ver", "canales.simular"], async () => ({ ...(await catalogoConDisponibilidad()), categorias: await q(`select * from categorias c order by ${ORDEN_CATEGORIAS}`) }));
export const POST = ruta("menu.gestionar", async ({ usuario, cuerpo }) => ({ id: await transaccion((tx) => guardarProducto(tx, usuario, cuerpo as never)) }));
