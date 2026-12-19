// Configuración del negocio editable por la propietaria. Los valores por defecto son NEUTROS (vacíos o
// conservadores): nada aquí son datos reales del negocio.
import { q, q1, type Tx } from "./db";

export type ConfigNegocio = {
  nombre_comercial: string;
  tiempo_preparacion_min: number;     // ETA mínima tras emitir comanda
  tiempo_preparacion_max: number;     // ETA máxima (umbral de demora)
  capacidad_pedidos_simultaneos: number; // a partir de aquí la ETA crece
  minutos_extra_por_carga: number;
  reserva_minutos: number;            // vigencia de la reserva de insumos esperando transferencia
  envio_centavos: number;             // costo de envío para domicilio directo (0 = sin definir/gratis)
  usa_horno_como_estado: boolean;
  transferencia: { banco: string; tipo_cuenta: string; numero: string; titular: string; identificacion: string; instrucciones: string };
  bancos_aceptados: string[];
  devolucion_limite_caja_centavos: number; // devoluciones por encima de este valor las autoriza administración o la propietaria
};

export const CONFIG_POR_DEFECTO: ConfigNegocio = {
  nombre_comercial: "Al Horno Pizzas",
  tiempo_preparacion_min: 10,
  tiempo_preparacion_max: 25,
  capacidad_pedidos_simultaneos: 6,
  minutos_extra_por_carga: 5,
  reserva_minutos: 30,
  envio_centavos: 0,
  usa_horno_como_estado: true,
  transferencia: { banco: "", tipo_cuenta: "", numero: "", titular: "", identificacion: "", instrucciones: "" },
  bancos_aceptados: ["Banco Ficticio Uno", "Banco Ficticio Dos"],
  devolucion_limite_caja_centavos: 1500,
};

export async function leerConfig(tx?: Tx): Promise<ConfigNegocio> {
  const r = await q1<{ valor: Partial<ConfigNegocio> }>("select valor from configuracion where clave = 'negocio'", [], tx);
  return { ...CONFIG_POR_DEFECTO, ...(r?.valor ?? {}), transferencia: { ...CONFIG_POR_DEFECTO.transferencia, ...(r?.valor?.transferencia ?? {}) } };
}

export async function guardarConfig(tx: Tx, valor: ConfigNegocio, usuarioId: string | null) {
  await q(`insert into configuracion(clave, valor, actualizado_por) values ('negocio', $1, $2)
           on conflict (clave) do update set valor = excluded.valor, actualizado_en = now(), actualizado_por = excluded.actualizado_por`,
    [JSON.stringify(valor), usuarioId], tx);
}

export function transferenciaConfigurada(c: ConfigNegocio) {
  const t = c.transferencia;
  return Boolean(t.banco && t.numero && t.titular);
}
