// Proveedores, órdenes de compra y recepción por lotes (FEFO). La recepción crea lotes y kardex; el costo unitario
// viene de la factura del proveedor y alimenta el costo promedio ponderado del insumo.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { entradaLote } from "./inventario";
import type { Actor } from "./seguridad/permisos";

export async function guardarProveedor(tx: Tx, actor: Actor, d: { id?: string; nombre: string; ruc?: string; contacto?: string; telefono?: string; email?: string; notas?: string }) {
  exigir(actor, "compras.gestionar");
  if (!d.nombre || d.nombre.trim().length < 2) throw falla("VALIDACION", "Nombre del proveedor requerido.");
  if (d.ruc && !/^\d{13}$/.test(d.ruc)) throw falla("VALIDACION", "RUC: 13 dígitos.");
  const vals = [d.nombre.trim().slice(0, 120), d.ruc || null, d.contacto?.slice(0, 80) || null, d.telefono?.slice(0, 30) || null, d.email?.slice(0, 120) || null, (d.notas ?? "").slice(0, 300)];
  const r = d.id ? await q1<{ id: string }>("update proveedores set nombre=$2, ruc=$3, contacto=$4, telefono=$5, email=$6, notas=$7 where id=$1 returning id", [d.id, ...vals], tx)
    : await q1<{ id: string }>("insert into proveedores(nombre, ruc, contacto, telefono, email, notas) values ($1,$2,$3,$4,$5,$6) returning id", vals, tx);
  await auditar(tx, actor, "compras.proveedor", "proveedor", r!.id);
  return r!.id;
}

export async function crearCompra(tx: Tx, actor: Actor, d: { proveedor_id: string; items: { insumo_id: string; cantidad: number; costo_total_centavos: number }[]; notas?: string }) {
  exigir(actor, "compras.gestionar");
  if (!d.items?.length || d.items.length > 80) throw falla("VALIDACION", "La compra necesita entre 1 y 80 líneas.");
  for (const i of d.items) if (!(i.cantidad > 0) || !(Number.isInteger(i.costo_total_centavos) && i.costo_total_centavos >= 0)) throw falla("VALIDACION", "Cantidades y costos deben ser positivos.");
  const c = await q1<{ id: string; numero: number }>("insert into compras(proveedor_id, notas, creado_por, estado) values ($1,$2,$3,'enviada') returning id, numero", [d.proveedor_id, (d.notas ?? "").slice(0, 300), actor.usuarioId], tx);
  let total = 0;
  for (const i of d.items) { await q("insert into compra_items(compra_id, insumo_id, cantidad, costo_total_centavos) values ($1,$2,$3,$4)", [c!.id, i.insumo_id, i.cantidad, i.costo_total_centavos], tx); total += i.costo_total_centavos; }
  await q("update compras set total_centavos=$2 where id=$1", [c!.id, total], tx);
  await auditar(tx, actor, "compras.crear", "compra", c!.id, { total });
  return c!;
}

/** Recepción (total o parcial): cada línea recibida crea un lote con su caducidad. */
export async function recibirCompra(tx: Tx, actor: Actor, compraId: string, d: { documento_proveedor?: string; lineas: { item_id: string; cantidad: number; caduca_en?: string | null; lote?: string }[]; registrar_gasto?: boolean }) {
  exigir(actor, "compras.gestionar");
  const c = await q1<{ id: string; numero: number; estado: string; proveedor_id: string }>("select * from compras where id=$1 for update", [compraId], tx);
  if (!c) throw falla("NO_ENCONTRADO", "Compra no encontrada.");
  if (!["enviada", "recibida_parcial"].includes(c.estado)) throw falla("ESTADO", "La compra no admite recepción.");
  let valor = 0;
  for (const l of d.lineas) {
    if (!(l.cantidad > 0)) continue;
    const it = await q1<{ insumo_id: string; cantidad: string; cantidad_recibida: string; costo_total_centavos: string }>("select * from compra_items where id=$1 and compra_id=$2 for update", [l.item_id, compraId], tx);
    if (!it) throw falla("VALIDACION", "Línea de compra no encontrada.");
    const pendiente = Number(it.cantidad) - Number(it.cantidad_recibida);
    if (l.cantidad > pendiente + 1e-9) throw falla("VALIDACION", `Se recibe más de lo pedido (pendiente ${pendiente}).`);
    if (l.caduca_en && !/^\d{4}-\d{2}-\d{2}$/.test(l.caduca_en)) throw falla("VALIDACION", "Fecha de caducidad no válida.");
    const unit = Number(it.costo_total_centavos) / Number(it.cantidad);
    await entradaLote(tx, { insumo_id: it.insumo_id, cantidad: l.cantidad, costo_unitario: Math.round(unit * 1e6) / 1e6, codigo: (l.lote?.trim() || `OC${c.numero}-${Date.now().toString(36)}`).slice(0, 60),
      caduca_en: l.caduca_en ?? null, compra_id: compraId, tipo: "compra", motivo: `Recepción OC #${c.numero}${d.documento_proveedor ? ` · fact. ${d.documento_proveedor}` : ""}`, usuario_id: actor.usuarioId });
    await q("update compra_items set cantidad_recibida = cantidad_recibida + $2 where id=$1", [l.item_id, l.cantidad], tx);
    valor += Math.round(unit * l.cantidad);
  }
  const resto = await q1<{ n: string }>("select count(*) n from compra_items where compra_id=$1 and cantidad_recibida < cantidad", [compraId], tx);
  const estado = Number(resto?.n) ? "recibida_parcial" : "recibida";
  await q("update compras set estado=$2, documento_proveedor=coalesce($3, documento_proveedor), recibido_en=now() where id=$1", [compraId, estado, d.documento_proveedor?.slice(0, 60) || null], tx);
  if (d.registrar_gasto && valor > 0) {
    await q("insert into gastos(fecha, categoria, descripcion, monto_centavos, metodo, proveedor_id, documento, compra_id, creado_por) values (current_date,'insumos',$1,$2,'transferencia',$3,$4,$5,$6)",
      [`Compra OC #${c.numero}`, valor, c.proveedor_id, d.documento_proveedor ?? null, compraId, actor.usuarioId], tx);
  }
  await auditar(tx, actor, "compras.recibir", "compra", compraId, { estado, valor });
  return { estado, valor_centavos: valor };
}
