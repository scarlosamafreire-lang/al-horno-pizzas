import { ruta, uuid } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { guardarProveedor, crearCompra, recibirCompra } from "@/server/compras";

export const GET = ruta(["compras.gestionar", "inventario.ver"], async () => ({
  proveedores: await q("select * from proveedores order by activo desc, nombre"),
  compras: await q(`select c.*, p.nombre proveedor, (select json_agg(json_build_object('id', ci.id, 'insumo_id', ci.insumo_id, 'insumo', i.nombre, 'unidad', i.unidad, 'cantidad', ci.cantidad, 'cantidad_recibida', ci.cantidad_recibida, 'costo_total_centavos', ci.costo_total_centavos) order by i.nombre)
      from compra_items ci join insumos i on i.id=ci.insumo_id where ci.compra_id=c.id) items from compras c join proveedores p on p.id=c.proveedor_id order by c.creado_en desc limit 100`),
  insumos: await q("select id, codigo, nombre, unidad, existencia, stock_minimo, costo_promedio from insumos where activo order by nombre"),
}));

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "proveedor": return { id: await transaccion((tx) => guardarProveedor(tx, usuario, b as never)) };
    case "crear": return transaccion((tx) => crearCompra(tx, usuario, { proveedor_id: uuid(b.proveedor_id), items: (b.items as never[]) ?? [], notas: String(b.notas ?? "") }));
    case "recibir": return transaccion((tx) => recibirCompra(tx, usuario, uuid(b.compra_id), { documento_proveedor: b.documento_proveedor as string, lineas: (b.lineas as never[]) ?? [], registrar_gasto: Boolean(b.registrar_gasto) }));
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
