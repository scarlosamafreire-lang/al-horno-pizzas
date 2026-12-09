import { exigirReautenticacion } from "@/server/seguridad/sesiones";
import { ruta, entero, uuid } from "@/server/http";
import { transaccion, q, pool } from "@/server/db";
import { falla } from "@/server/errores";
import { abrirTurno, cerrarTurno, movimientoManual, reembolsar, resumenTurno, turnoAbierto } from "@/server/caja";
import { alertasOperativas } from "@/server/consultas";
import { leerConfig } from "@/server/config";

export const GET = ruta(["caja.turno", "caja.verificar_transferencias"], async () => {
  const t = await turnoAbierto();
  const cfg = await leerConfig();
  return {
    turno: t, resumen: t ? await resumenTurno(pool(), t.id).catch(() => null) : null, alertas: await alertasOperativas(), bancos: cfg.bancos_aceptados,
    turnos: await q("select id, numero, abierto_en, cerrado_en, estado, fondo_inicial_centavos, efectivo_esperado_centavos, efectivo_contado_centavos, diferencia_centavos from turnos_caja order by abierto_en desc limit 15"),
    movimientos: t ? await q("select m.*, u.nombre usuario from movimientos_caja m join usuarios u on u.id=m.usuario_id where turno_id=$1 order by en desc limit 100", [t.id]) : [],
  };
});

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "abrir": return transaccion((tx) => abrirTurno(tx, usuario, entero(b.fondo_centavos)));
    case "cerrar": return transaccion((tx) => cerrarTurno(tx, usuario, { efectivo_contado_centavos: entero(b.efectivo_contado_centavos), observaciones: String(b.observaciones ?? ""),
      denominaciones: b.denominaciones && typeof b.denominaciones === "object" ? Object.fromEntries(Object.entries(b.denominaciones as Record<string, unknown>).slice(0, 20).map(([k, v]) => [k, entero(v)])) : null,
      tarjeta_lote_centavos: b.tarjeta_lote_centavos == null || b.tarjeta_lote_centavos === "" ? null : entero(b.tarjeta_lote_centavos) }));
    case "retiro": case "ingreso": await transaccion((tx) => movimientoManual(tx, usuario, { tipo: b.accion as never, monto_centavos: entero(b.monto_centavos), concepto: String(b.concepto ?? "") })); return { ok: true };
    case "reembolso": exigirReautenticacion(usuario, "registrar un reembolso"); await transaccion((tx) => reembolsar(tx, usuario, uuid(b.pago_id), String(b.motivo ?? ""))); return { ok: true };
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
