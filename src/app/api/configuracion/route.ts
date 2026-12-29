import { exigirReautenticacion } from "@/server/seguridad/sesiones";
import { ruta } from "@/server/http";
import { transaccion } from "@/server/db";
import { falla } from "@/server/errores";
import { leerConfig, guardarConfig, type ConfigNegocio } from "@/server/config";
import { auditar } from "@/server/auditoria";

export const GET = ruta(["configuracion.gestionar", "caja.turno", "canales.simular"], async () => ({ config: await leerConfig() }));

export const POST = ruta<{ config: ConfigNegocio }>("configuracion.gestionar", async ({ usuario, cuerpo }) => {
  exigirReautenticacion(usuario, "cambiar la configuración del negocio");
  const c = cuerpo.config;
  const ent = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  if (!c || !ent(c.tiempo_preparacion_min, 1, 120) || !ent(c.tiempo_preparacion_max, 1, 180) || c.tiempo_preparacion_max < c.tiempo_preparacion_min) throw falla("VALIDACION", "Tiempos de preparación no válidos.");
  if (!ent(c.capacidad_pedidos_simultaneos, 1, 100) || !ent(c.minutos_extra_por_carga, 0, 60) || !ent(c.reserva_minutos, 5, 240) || !ent(c.envio_centavos, 0, 100000) || !ent(c.devolucion_limite_caja_centavos, 0, 100000)) throw falla("VALIDACION", "Parámetros operativos no válidos.");
  if (c.envio_centavos !== 0 && c.envio_centavos < 150) throw falla("VALIDACION", "Valor del domicilio propuesto: mínimo $1,50 (o 0 si no hay valor propuesto).");
  if (!Array.isArray(c.bancos_aceptados) || !c.bancos_aceptados.length) throw falla("VALIDACION", "Indica al menos un banco aceptado.");
  const limpio: ConfigNegocio = { ...c, nombre_comercial: String(c.nombre_comercial).slice(0, 80), bancos_aceptados: c.bancos_aceptados.map((x) => String(x).slice(0, 60)).slice(0, 10),
    transferencia: Object.fromEntries(Object.entries(c.transferencia ?? {}).map(([k, v]) => [k, String(v ?? "").slice(0, 300)])) as ConfigNegocio["transferencia"], usa_horno_como_estado: Boolean(c.usa_horno_como_estado) };
  await transaccion(async (tx) => { await guardarConfig(tx, limpio, usuario.usuarioId); await auditar(tx, usuario, "configuracion.negocio", "configuracion", "negocio", { tiempos: [c.tiempo_preparacion_min, c.tiempo_preparacion_max], transferencia_configurada: Boolean(c.transferencia?.numero) }); });
  return { ok: true };
});
