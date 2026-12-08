import { simulacionPermitida } from "@/lib/ambiente";
import { exigirReautenticacion } from "@/server/seguridad/sesiones";
import { ruta, uuid, param } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { crearNotaCredito, transmitir } from "@/server/fiscal/emision";
import { leerConfigFiscal, guardarConfigFiscal, validarConfigFiscal, produccionPermitida, type ConfigFiscal } from "@/server/fiscal/configuracion";
import { exigir } from "@/server/guardias";
import { auditar } from "@/server/auditoria";

export const GET = ruta(["facturacion.emitir", "finanzas.ver"], async ({ req }) => {
  const estado = param(req, "estado");
  return {
    comprobantes: await q(`select c.id, c.cod_doc, c.estab, c.pto_emi, c.secuencial, c.clave_acceso, c.fecha_emision, c.estado, c.importe_total_centavos, c.simulado, c.certificado_prueba, c.numero_autorizacion,
        c.comprador->>'razonSocial' comprador, c.comprador->>'identificacion' identificacion, c.mensajes, c.intentos, c.creado_en, p.numero pedido, c.documento_modificado_id
      from comprobantes c left join pedidos p on p.id=c.pedido_id ${estado ? "where c.estado=$1" : ""} order by c.creado_en desc limit 200`, estado ? [estado] : []),
    pendientes: await q(`select id, numero, canal, total_centavos, estado_pago, estado_fiscal, creado_en from pedidos where estado <> 'cancelado' and estado_pago in ('pagado','pagado_plataforma') and estado_fiscal in ('pendiente','rechazado','incidencia') order by creado_en desc limit 100`),
    config: await leerConfigFiscal(),
    simulacion: (await q<{ valor: string }>("select valor #>> '{}' valor from configuracion where clave='sri_simulacion'"))[0]?.valor ?? "autoriza",
    produccion_permitida: produccionPermitida(), transmision_real: process.env.SRI_TRANSMISION_HABILITADA === "si",
  };
});

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "transmitir": return transmitir(usuario, uuid(b.id));
    case "nota_credito": { exigir(usuario, "facturacion.emitir"); exigirReautenticacion(usuario, "emitir una nota de crédito"); const nc = await transaccion((tx) => crearNotaCredito(tx, usuario, uuid(b.id), String(b.motivo ?? ""))); return { ...nc, envio: await transmitir(usuario, nc.id) }; }
    case "simulacion": {
      exigir(usuario, "facturacion.configurar");
      if (!simulacionPermitida()) throw falla("DESACTIVADO", "El simulador del SRI no existe en producción.");
      if (!["autoriza", "rechaza", "devuelve", "sin_conexion"].includes(String(b.modo))) throw falla("VALIDACION", "Modo no válido.");
      await transaccion(async (tx) => {
        await q("insert into configuracion(clave, valor, actualizado_por) values ('sri_simulacion', to_jsonb($1::text), $2) on conflict (clave) do update set valor=excluded.valor, actualizado_en=now(), actualizado_por=excluded.actualizado_por", [b.modo, usuario.usuarioId], tx);
        await auditar(tx, usuario, "fiscal.simulacion", "configuracion", "sri_simulacion", { modo: b.modo });
      });
      return { ok: true };
    }
    case "config": {
      exigirReautenticacion(usuario, "cambiar los datos del emisor");
      exigir(usuario, "facturacion.configurar");
      const c = b.config as ConfigFiscal;
      const errores = validarConfigFiscal(c);
      if (errores.length) throw falla("VALIDACION", errores.join(" "));
      if (c.ambiente === "2" && !produccionPermitida()) throw falla("PROHIBIDO", "El ambiente de producción del SRI está bloqueado hasta autorización de Presidencia.");
      await transaccion(async (tx) => { await guardarConfigFiscal(tx, c); await auditar(tx, usuario, "fiscal.configurar", "configuracion", "fiscal", { ruc: c.ruc, ambiente: c.ambiente, estab: c.estab, pto_emi: c.pto_emi }); });
      return { ok: true };
    }
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
