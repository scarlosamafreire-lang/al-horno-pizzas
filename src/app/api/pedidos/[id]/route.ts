import { ruta, uuid } from "@/server/http";
import { detallePedido } from "@/server/consultas";
export const GET = ruta(["pedidos.ver", "cocina.operar", "despacho.operar"], async ({ req }) => detallePedido(uuid(new URL(req.url).pathname.split("/")[3])));
