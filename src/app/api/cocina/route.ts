import { ruta } from "@/server/http";
import { datosCocina } from "@/server/consultas";
export const GET = ruta(["cocina.operar", "pedidos.ver"], async () => datosCocina());
