// Buscador de clientes para Vender y para la factura (nombre, teléfono, cédula/RUC o correo). Devuelve hasta 8 resultados.
import { ruta, param } from "@/server/http";
import { buscarClientes } from "@/server/crm";

export const GET = ruta(["clientes.ver", "pos.vender", "facturacion.emitir"], async ({ req }) => ({ clientes: await buscarClientes(param(req, "q") ?? "") }));
