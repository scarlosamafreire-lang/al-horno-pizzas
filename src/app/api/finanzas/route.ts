import { ruta, param, uuid, entero } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { validarRango, exportarVentasCsv, resumenFinanciero, rentabilidadPorProducto, rentabilidadPorCanal, registrarGasto, crearLiquidacion, registrarPagoLiquidacion, importarExtracto, pendientesConciliacion } from "@/server/finanzas";

export const GET = ruta("finanzas.ver", async ({ req }) => {
  const r = validarRango({ desde: param(req, "desde") ?? undefined, hasta: param(req, "hasta") ?? undefined });
  if (param(req, "exportar") === "ventas") {
    return new Response(await exportarVentasCsv(r), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="ventas-${r.desde}-${r.hasta}.csv"`, "Cache-Control": "no-store" } });
  }
  const [resumen, productos, canales, gastos, liquidaciones, conciliacion, turnos] = await Promise.all([
    resumenFinanciero(r), rentabilidadPorProducto(r), rentabilidadPorCanal(r),
    q("select g.*, p.nombre proveedor, u.nombre usuario from gastos g left join proveedores p on p.id=g.proveedor_id join usuarios u on u.id=g.creado_por where g.fecha between $1 and $2 order by g.fecha desc, g.creado_en desc", [r.desde, r.hasta]),
    q("select l.*, (select count(*) from liquidacion_pedidos lp where lp.liquidacion_id=l.id)::int pedidos from liquidaciones l order by l.creado_en desc limit 50"),
    pendientesConciliacion(),
    q("select t.numero, t.abierto_en, t.cerrado_en, t.estado, t.fondo_inicial_centavos, t.efectivo_esperado_centavos, t.efectivo_contado_centavos, t.diferencia_centavos, t.observaciones, ua.nombre abrio, uc.nombre cerro from turnos_caja t join usuarios ua on ua.id=t.abierto_por left join usuarios uc on uc.id=t.cerrado_por order by t.abierto_en desc limit 30"),
  ]);
  return { rango: r, resumen, productos, canales, gastos, liquidaciones, conciliacion, turnos };
});

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "gasto": return { id: await transaccion((tx) => registrarGasto(tx, usuario, { fecha: String(b.fecha ?? ""), categoria: String(b.categoria ?? ""), descripcion: String(b.descripcion ?? ""), monto_centavos: entero(b.monto_centavos), metodo: String(b.metodo ?? ""), proveedor_id: b.proveedor_id ? uuid(b.proveedor_id) : null, documento: (b.documento as string) || null, desde_caja: Boolean(b.desde_caja) })) };
    case "liquidacion": {
      const ids = typeof b.ids_externos === "string" ? b.ids_externos.split(/[\s,;]+/).filter(Boolean) : Array.isArray(b.ids_externos) ? b.ids_externos.map(String) : null;
      return transaccion((tx) => crearLiquidacion(tx, usuario, { canal: b.canal as never, desde: String(b.desde), hasta: String(b.hasta), comision_centavos: entero(b.comision_centavos),
        venta_bruta_centavos: b.venta_bruta_centavos == null || b.venta_bruta_centavos === "" ? null : entero(b.venta_bruta_centavos),
        retenciones_centavos: entero(b.retenciones_centavos ?? 0), otros_cargos_centavos: entero(b.otros_cargos_centavos ?? 0), ids_externos: ids?.length ? ids : null, notas: String(b.notas ?? "") }));
    }
    case "pago_liquidacion": return transaccion((tx) => registrarPagoLiquidacion(tx, usuario, uuid(b.id), { neto_recibido_centavos: entero(b.neto_recibido_centavos), recibido_en: String(b.recibido_en ?? ""), referencia_bancaria: String(b.referencia_bancaria ?? "") }));
    case "extracto": return transaccion((tx) => importarExtracto(tx, usuario, String(b.banco ?? "").slice(0, 60), String(b.csv ?? "")));
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
