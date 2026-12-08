import { ruta, uuid, param } from "@/server/http";
import { transaccion, q, q1 } from "@/server/db";
import { falla } from "@/server/errores";
import { registrarMerma, ajustarInventario } from "@/server/inventario";
import { exigir } from "@/server/guardias";
import { auditar } from "@/server/auditoria";

export const GET = ruta("inventario.ver", async ({ req }) => {
  const insumo = param(req, "insumo");
  const [insumos, lotes, mermas] = await Promise.all([
    q(`select i.*, i.existencia - i.reservado libre, (select min(caduca_en) from lotes l where l.insumo_id=i.id and l.disponible>0) proxima_caducidad,
        (select count(*) from lotes l where l.insumo_id=i.id and l.disponible>0)::int lotes_activos from insumos i order by i.tipo, i.nombre`),
    q("select l.*, i.nombre insumo, i.unidad from lotes l join insumos i on i.id=l.insumo_id where l.disponible > 0 order by l.caduca_en nulls last, l.recibido_en"),
    q("select m.*, i.nombre insumo, i.unidad, u.nombre usuario, p.numero pedido from mermas m join insumos i on i.id=m.insumo_id left join usuarios u on u.id=m.usuario_id left join pedidos p on p.id=m.pedido_id order by m.en desc limit 100"),
  ]);
  const kardex = await q(`select k.*, i.nombre insumo, i.unidad, l.codigo lote, p.numero pedido from kardex k join insumos i on i.id=k.insumo_id left join lotes l on l.id=k.lote_id left join pedidos p on p.id=k.pedido_id
     ${insumo ? "where k.insumo_id = $1" : ""} order by k.id desc limit 200`, insumo ? [uuid(insumo)] : []);
  return { insumos, lotes, mermas, kardex };
});

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  switch (b.accion) {
    case "merma": await transaccion((tx) => registrarMerma(tx, usuario, { insumo_id: uuid(b.insumo_id), cantidad: Number(b.cantidad), motivo: String(b.motivo ?? ""), origen: b.origen === "vencimiento" ? "vencimiento" : "operativa", lote_id: b.lote_id ? uuid(b.lote_id) : null })); return { ok: true };
    case "ajuste": await transaccion((tx) => ajustarInventario(tx, usuario, { insumo_id: uuid(b.insumo_id), cantidad: Number(b.cantidad), sentido: b.sentido === "entrada" ? "entrada" : "salida", motivo: String(b.motivo ?? ""), costo_unitario: b.costo_unitario == null ? undefined : Number(b.costo_unitario), caduca_en: (b.caduca_en as string) || null })); return { ok: true };
    case "insumo": {
      exigir(usuario, "inventario.ajustar");
      const codigo = String(b.codigo ?? "").trim().toUpperCase();
      if (!/^[A-Z0-9-]{2,25}$/.test(codigo) || !String(b.nombre ?? "").trim()) throw falla("VALIDACION", "Código y nombre requeridos.");
      if (!["g", "ml", "und"].includes(String(b.unidad))) throw falla("VALIDACION", "Unidad: g, ml o und.");
      const min = Number(b.stock_minimo ?? 0);
      if (!(min >= 0)) throw falla("VALIDACION", "Stock mínimo no válido.");
      return transaccion(async (tx) => {
        const r = b.id ? await q1<{ id: string }>("update insumos set codigo=$2, nombre=$3, stock_minimo=$4, activo=$5, version=version+1 where id=$1 returning id", [uuid(b.id), codigo, String(b.nombre).trim().slice(0, 80), min, b.activo !== false], tx)
          : await q1<{ id: string }>("insert into insumos(codigo, nombre, unidad, tipo, stock_minimo) values ($1,$2,$3,$4,$5) returning id", [codigo, String(b.nombre).trim().slice(0, 80), b.unidad, ["empaque", "bebida"].includes(String(b.tipo)) ? b.tipo : "ingrediente", min], tx);
        if (!r) throw falla("NO_ENCONTRADO", "Insumo no encontrado.");
        await auditar(tx, usuario, b.id ? "inventario.insumo_editar" : "inventario.insumo_crear", "insumo", r.id, { codigo, stock_minimo: min });
        return { id: r.id };
      });
    }
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
