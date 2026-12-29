// AHP-004 §3: modificación controlada de un pedido existente.
// Reglas:
//  • Solo pedidos propios (mostrador o WhatsApp) que aún no están listos: recibido, pendiente de pago, confirmado, en
//    preparación o en horno. Un pedido listo, entregado, cancelado, de plataforma o con comprobante fiscal vigente se
//    corrige con devolución, nota de crédito o en la plataforma, nunca reescribiendo lo vendido.
//  • Antes de la comanda basta vender (pos.vender); con la comanda en cocina hace falta pedidos.gestionar.
//  • Las líneas que no cambian conservan su precio y su fórmula congelados; las nuevas o cambiadas se cotizan con el
//    catálogo vigente. Descuentos, impuestos (en la factura) y totales se recalculan en el servidor.
//  • Inventario: antes de la comanda se ajusta la reserva; después, lo agregado se consume en el momento (FEFO) y lo
//    retirado queda como merma «modificacion» (ya estaba preparado) salvo recuperación física verificada.
//  • Nada se borra: cada versión queda en pedido_versiones (inmutable) con sus cambios; la primera edición guarda la
//    versión 1 (el pedido original). Cocina recibe el aviso en el KDS y en su impresora y debe confirmarlo.
import type { PoolClient } from "pg";
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { bloquearPedido, cotizar, evento, type ItemEntrada, type LineaCotizada } from "./pedidos";
import { reservar, consumirReservas, entradaLote } from "./inventario";
import { encolarModificacion, textoModificacion, type CambioComanda } from "./impresion";
import { r3, type Consumo, type Modalidad } from "./recetas";
import { puede, type Actor } from "./seguridad/permisos";

export type ItemEdicion = ItemEntrada & { item_id?: string | null };
export type EntradaEdicion = {
  items: ItemEdicion[]; motivo: string; version?: number;
  descuento_manual_centavos?: number | null; notas?: string | null;
  destino_retirados?: "merma" | "recuperar";
};

export const ESTADOS_EDITABLES = ["recibido", "pendiente_pago", "confirmado", "en_preparacion", "en_horno"];

type FilaItem = { id: string; producto_id: string; tamano_id: string | null; masa_id: string | null; cantidad: number; descripcion: string; notas: string; precio_unitario_centavos: string;
  total_centavos: string; extras: { extra_id: string; codigo: string; nombre: string; precio_centavos: number; incluido?: boolean }[]; formula: { insumo_id: string; cantidad: number; versiones?: string[] }[];
  costo_centavos: string | null; iva_codigo: string; codigo_externo: string | null };
type LineaNueva = { item_id: string | null; producto_id: string; tamano_id: string | null; masa_id: string | null; cantidad: number; descripcion: string; notas: string;
  precio_unitario_centavos: number; total_centavos: number; extras: FilaItem["extras"]; formula: { insumo_id: string; cantidad: number; versiones?: string[] }[];
  costo_centavos: number | null; iva_codigo: string; codigo_externo: string | null };

const firma = (x: { producto_id: string; tamano_id: string | null; masa_id: string | null; extras: { extra_id: string; incluido?: boolean }[] | string[]; incluidos?: string[] }) =>
  [x.producto_id, x.tamano_id ?? "", x.masa_id ?? "", [...x.extras.map((e) => (typeof e === "string" ? e : `${e.incluido ? "i:" : ""}${e.extra_id}`)), ...(x.incluidos ?? []).map((i) => `i:${i}`)].sort().join(",")].join("|");
const texto = (l: { cantidad: number; descripcion: string; extras: { nombre: string; incluido?: boolean }[]; notas: string }) =>
  `${l.cantidad}× ${l.descripcion}${l.extras.some((e) => !e.incluido) ? ` + ${l.extras.filter((e) => !e.incluido).map((e) => e.nombre).join(", ")}` : ""}${l.notas ? ` («${l.notas}»)` : ""}`;
const consumoDe = (ls: { formula: { insumo_id: string; cantidad: number }[] }[]): Consumo => {
  const c: Consumo = new Map();
  for (const l of ls) for (const f of l.formula) c.set(f.insumo_id, r3((c.get(f.insumo_id) ?? 0) + Number(f.cantidad)));
  return c;
};
const fotoItems = (ls: { producto_id: string; descripcion: string; cantidad: number; total_centavos: number | string; extras: { nombre: string }[]; notas: string; precio_unitario_centavos: number | string }[]) =>
  ls.map((l) => ({ producto_id: l.producto_id, descripcion: l.descripcion, cantidad: l.cantidad, extras: l.extras.map((e) => e.nombre), notas: l.notas, precio_unitario_centavos: Number(l.precio_unitario_centavos), total_centavos: Number(l.total_centavos) }));

/** Costo unitario promedio al que este pedido consumió un insumo (para valorar mermas o recuperaciones). */
async function costoConsumido(tx: Tx, pedidoId: string, insumoId: string) {
  const r = await q1<{ c: string | null; neto: string }>(
    `select sum(-cantidad * costo_unitario) filter (where tipo='consumo') / nullif(-sum(cantidad) filter (where tipo='consumo'), 0) c,
            coalesce(-sum(cantidad) filter (where tipo='consumo'), 0) - coalesce(sum(cantidad) filter (where tipo='recuperacion'), 0) neto
     from kardex where pedido_id=$1 and insumo_id=$2`, [pedidoId, insumoId], tx);
  return { costo: r?.c == null ? null : Number(r.c), neto: Number(r?.neto ?? 0) };
}

export async function editarPedido(tx: PoolClient, actor: Actor, pedidoId: string, d: EntradaEdicion) {
  if (!puede(actor, "pos.vender") && !puede(actor, "pedidos.gestionar")) exigir(actor, "pedidos.gestionar");
  const motivo = (d.motivo ?? "").trim();
  if (motivo.length < 4) throw falla("VALIDACION", "Indica el motivo de la modificación (lo verá cocina).");
  if (!Array.isArray(d.items)) throw falla("VALIDACION", "Faltan las líneas del pedido.");
  if (!d.items.length) throw falla("VALIDACION", "Un pedido no queda sin productos: para eso se cancela.");
  const p = await bloquearPedido(tx, pedidoId, d.version);
  const extra = await q1<{ promocion_id: string | null; subtotal_centavos: string; descuento_centavos: string; envio_centavos: string; descuento_financiado_por: string | null; revision: number; revision_cocina: number; estado_pago: string; reserva_expira_en: Date | null }>(
    "select promocion_id, subtotal_centavos, descuento_centavos, envio_centavos, descuento_financiado_por, revision, revision_cocina, estado_pago, reserva_expira_en from pedidos where id=$1", [pedidoId], tx);
  const e = extra!;

  // ── estado, canal y documentos: qué se puede editar ──
  if (p.canal === "pedidosya" || p.canal === "ubereats") throw falla("ESTADO", "Un pedido de plataforma se modifica en la plataforma; aquí solo se registra lo que ella informa.");
  if (!ESTADOS_EDITABLES.includes(p.estado)) throw falla("ESTADO", p.estado === "finalizado"
    ? "El pedido ya fue entregado: registra una devolución, no una modificación." : `Un pedido ${p.estado.replace("_", " ")} ya no se modifica.`);
  const enCocina = Boolean(p.comanda_emitida_en);
  if (enCocina) exigir(actor, "pedidos.gestionar");
  const factura = await q1<{ id: string }>("select id from comprobantes where pedido_id=$1 and cod_doc='01' and estado not in ('devuelto','no_autorizado','anulado_nc')", [pedidoId], tx);
  if (factura) throw falla("ESTADO", "El pedido ya tiene factura: corrígelo con una devolución y su nota de crédito, sin alterar la factura.");
  if ((await q1<{ n: string }>("select count(*) n from devoluciones where pedido_id=$1", [pedidoId], tx))?.n !== "0") throw falla("ESTADO", "El pedido tiene devoluciones registradas.");

  // ── líneas actuales y nuevas ──
  const actuales = await q<FilaItem>("select * from pedido_items where pedido_id=$1 order by id", [pedidoId], tx);
  const porId = new Map(actuales.map((x) => [x.id, x]));
  const vistos = new Set<string>();
  for (const it of d.items) {
    if (it.item_id) {
      if (!porId.has(it.item_id)) throw falla("VALIDACION", "Una línea no pertenece a este pedido.");
      if (vistos.has(it.item_id)) throw falla("VALIDACION", "Una línea aparece dos veces.");
      vistos.add(it.item_id);
    }
  }
  const nuevas: LineaNueva[] = [];
  const porCotizar: { idx: number; it: ItemEdicion }[] = [];
  d.items.forEach((it, idx) => {
    const cantidad = Number(it.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) throw falla("VALIDACION", "Cantidad no válida (1 a 50).");
    const a = it.item_id ? porId.get(it.item_id)! : null;
    const notas = (it.notas ?? "").trim().slice(0, 200);
    if (a && firma(a) === firma({ producto_id: it.producto_id, tamano_id: it.tamano_id ?? null, masa_id: it.masa_id ?? null, extras: it.extras ?? [], incluidos: it.incluidos ?? [] })) {
      // misma combinación: conserva precio y fórmula congelados; solo escala por la cantidad
      const f = cantidad / a.cantidad;
      nuevas[idx] = { item_id: a.id, producto_id: a.producto_id, tamano_id: a.tamano_id, masa_id: a.masa_id, cantidad, descripcion: a.descripcion, notas,
        precio_unitario_centavos: Number(a.precio_unitario_centavos), total_centavos: Number(a.precio_unitario_centavos) * cantidad, extras: a.extras,
        formula: a.formula.map((x) => ({ ...x, cantidad: r3(Number(x.cantidad) * f) })), costo_centavos: a.costo_centavos == null ? null : Math.round(Number(a.costo_centavos) * f * 1e6) / 1e6,
        iva_codigo: a.iva_codigo, codigo_externo: a.codigo_externo };
    } else porCotizar.push({ idx, it: { ...it, cantidad, notas } });
  });
  if (porCotizar.length) {
    const cot: LineaCotizada[] = await cotizar(tx, porCotizar.map((x) => x.it), p.modalidad as Modalidad);
    const faltan = cot.flatMap((l) => l.faltantes);
    if (faltan.length) throw falla("VALIDACION", `No se puede vender: ${[...new Set(faltan)].join(", ")} pendiente de aprobación.`);
    porCotizar.forEach(({ idx, it }, k) => {
      const l = cot[k];
      nuevas[idx] = { item_id: it.item_id ?? null, producto_id: l.producto_id, tamano_id: l.tamano_id, masa_id: l.masa_id, cantidad: l.cantidad, descripcion: l.descripcion, notas: l.notas,
        precio_unitario_centavos: l.precio_unitario_centavos, total_centavos: l.total_centavos, extras: l.extras, formula: l.formula.map((f) => ({ ...f, versiones: l.versiones })),
        costo_centavos: l.costo_centavos, iva_codigo: l.iva_codigo, codigo_externo: l.codigo_externo };
    });
  }

  // ── cambios que verá cocina ──
  const cambios: CambioComanda[] = [];
  for (const a of actuales) if (!vistos.has(a.id)) cambios.push({ tipo: "retirado", descripcion: texto(a) });
  for (const n of nuevas) {
    if (!n.item_id) { cambios.push({ tipo: "agregado", descripcion: texto(n) }); continue; }
    const a = porId.get(n.item_id)!;
    if (texto(a) !== texto(n)) cambios.push({ tipo: "modificado", descripcion: n.descripcion, antes: texto(a), despues: texto(n) });
  }
  const notasPedido = d.notas == null ? p.notas : d.notas.trim().slice(0, 300);
  if (notasPedido !== p.notas) cambios.push({ tipo: "modificado", descripcion: "Nota del pedido", antes: p.notas || "(sin nota)", despues: notasPedido || "(sin nota)" });

  // ── totales ──
  const subtotal = nuevas.reduce((s, l) => s + l.total_centavos, 0);
  const advertencias: string[] = [];
  let descuento = Number(e.descuento_centavos);
  if (e.promocion_id) {
    const pr = await q1<{ tipo: string; valor: string; minimo_centavos: string; codigo: string }>("select tipo, valor, minimo_centavos, codigo from promociones where id=$1", [e.promocion_id], tx);
    if (pr && subtotal < Number(pr.minimo_centavos)) { descuento = 0; advertencias.push(`El cupón ${pr.codigo} ya no aplica: el pedido quedó bajo su mínimo de compra.`); }
    else if (pr) descuento = pr.tipo === "porcentaje" ? Math.round((subtotal * Number(pr.valor)) / 100) : Math.min(Number(pr.valor), subtotal);
  }
  if (d.descuento_manual_centavos != null) {
    const m = Math.round(Number(d.descuento_manual_centavos));
    if (m !== Number(e.descuento_centavos)) {
      exigir(actor, "descuentos.manual");
      if (e.promocion_id) throw falla("VALIDACION", "No se combinan cupón y descuento manual.");
      if (!(m >= 0 && m <= subtotal)) throw falla("VALIDACION", "Descuento manual fuera de rango.");
      descuento = m;
      cambios.push({ tipo: "modificado", descripcion: "Descuento", antes: `$${(Number(e.descuento_centavos) / 100).toFixed(2)}`, despues: `$${(m / 100).toFixed(2)}` });
    }
  } else if (!e.promocion_id) descuento = Math.min(descuento, subtotal);
  const envio = Number(e.envio_centavos);
  const total = subtotal - descuento + envio;
  const totalAnterior = Number(p.total_centavos);
  if (!cambios.length && total === totalAnterior) throw falla("VALIDACION", "No hay cambios que guardar.");

  // ── inventario ──
  const antes = consumoDe(actuales), despues = consumoDe(nuevas);
  const ids = [...new Set([...antes.keys(), ...despues.keys()])].sort();
  const delta = new Map(ids.map((i) => [i, r3((despues.get(i) ?? 0) - (antes.get(i) ?? 0))]));
  const revision = e.revision + 1;
  const insumos: { consumido_adicional: Record<string, number>; retirado: Record<string, number>; destino: string | null; costo_retirado_centavos: number } = { consumido_adicional: {}, retirado: {}, destino: null, costo_retirado_centavos: 0 };
  if (!enCocina) {
    const activas = await q<{ insumo_id: string; cantidad: string }>("select insumo_id, cantidad from reservas where pedido_id=$1 and estado='activa' order by insumo_id for update", [pedidoId], tx);
    if (activas.length) {
      // la reserva pasa a ser EXACTAMENTE el consumo nuevo: sube lo que falta (o falla por stock) y libera lo que sobra
      const reservado = new Map(activas.map((r) => [r.insumo_id, Number(r.cantidad)]));
      const subir: Consumo = new Map();
      for (const i of ids) {
        const dif = r3((despues.get(i) ?? 0) - (reservado.get(i) ?? 0));
        if (dif > 0) subir.set(i, dif);
        else if (dif < 0) {
          await q("update insumos set reservado = reservado - $2::numeric where id=$1", [i, (-dif).toFixed(3)], tx);
          const queda = r3((reservado.get(i) ?? 0) + dif);
          await q("update reservas set cantidad = case when $3::numeric > 0 then $3::numeric else cantidad end, estado = case when $3::numeric > 0 then 'activa' else 'liberada' end where pedido_id=$1 and insumo_id=$2", [pedidoId, i, queda.toFixed(3)], tx);
        }
      }
      if (subir.size) await reservar(tx, pedidoId, subir, e.reserva_expira_en);
    }
  } else {
    const mas: Consumo = new Map([...delta].filter(([, v]) => v > 0));
    if (mas.size) {
      await reservar(tx, pedidoId, mas, null); // falla completo (STOCK) si no hay existencias para lo agregado
      await consumirReservas(tx, pedidoId, actor.usuarioId, revision);
      insumos.consumido_adicional = Object.fromEntries(mas);
    }
    const menos = [...delta].filter(([, v]) => v < 0);
    if (menos.length) {
      const destino = d.destino_retirados === "recuperar" ? "recuperar" : "merma";
      if (destino === "recuperar") exigir(actor, "inventario.ajustar");
      insumos.destino = destino;
      for (const [insumoId, v] of menos) {
        const cant = r3(-v);
        const c = await costoConsumido(tx, pedidoId, insumoId);
        const costo = c.costo == null ? null : Math.round(c.costo * cant * 1e6) / 1e6;
        insumos.retirado[insumoId] = cant;
        insumos.costo_retirado_centavos += costo ?? 0;
        if (destino === "recuperar") {
          if (cant > c.neto + 1e-9) throw falla("VALIDACION", "No se puede recuperar más de lo consumido por el pedido.");
          await entradaLote(tx, { insumo_id: insumoId, cantidad: cant, costo_unitario: c.costo ?? 0, codigo: `MOD-${p.numero}-V${revision}-${insumoId.slice(0, 8)}`, tipo: "recuperacion",
            motivo: `Retirado sin preparar del pedido #${p.numero} (versión ${revision}): ${motivo}`.slice(0, 200), usuario_id: actor.usuarioId, pedido_id: pedidoId });
        } else {
          await q("insert into mermas(insumo_id, cantidad, costo_centavos, origen, motivo, pedido_id, usuario_id) values ($1,$2,$3,'modificacion',$4,$5,$6)",
            [insumoId, cant.toFixed(3), costo, `Modificación #${p.numero} v${revision}: ${motivo}`.slice(0, 200), pedidoId, actor.usuarioId], tx);
        }
      }
      insumos.costo_retirado_centavos = Math.round(insumos.costo_retirado_centavos);
    }
  }

  // ── versiones (inmutables) ──
  const totalesDe = (st: number, de: number, en: number) => ({ subtotal_centavos: st, descuento_centavos: de, envio_centavos: en, total_centavos: st - de + en });
  if (e.revision === 1) {
    await q(`insert into pedido_versiones(pedido_id, revision, usuario_id, actor, motivo, estado_pedido, items, totales) values ($1,1,null,'sistema:registro','Pedido original',$2,$3,$4)
             on conflict (pedido_id, revision) do nothing`,
      [pedidoId, p.estado, JSON.stringify(fotoItems(actuales)), JSON.stringify(totalesDe(Number(e.subtotal_centavos), Number(e.descuento_centavos), envio))], tx);
  }
  await q(`insert into pedido_versiones(pedido_id, revision, usuario_id, actor, motivo, estado_pedido, items, totales, cambios, diferencia_centavos, insumos) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [pedidoId, revision, actor.usuarioId, `${actor.tipo}:${actor.nombre}`, motivo.slice(0, 300), p.estado, JSON.stringify(fotoItems(nuevas)), JSON.stringify(totalesDe(subtotal, descuento, envio)),
      JSON.stringify(cambios), total - totalAnterior, JSON.stringify(insumos)], tx);

  // ── líneas vigentes ──
  for (const a of actuales) if (!vistos.has(a.id)) await q("delete from pedido_items where id=$1", [a.id], tx);
  for (const n of nuevas) {
    const vals = [n.producto_id, n.tamano_id, n.masa_id, n.cantidad, n.descripcion, n.precio_unitario_centavos, n.total_centavos, JSON.stringify(n.extras), n.notas, n.codigo_externo, JSON.stringify(n.formula), n.costo_centavos, n.iva_codigo];
    if (n.item_id) await q(`update pedido_items set producto_id=$2, tamano_id=$3, masa_id=$4, cantidad=$5, descripcion=$6, precio_unitario_centavos=$7, total_centavos=$8, extras=$9, notas=$10, codigo_externo=$11, formula=$12, costo_centavos=$13, iva_codigo=$14 where id=$1`, [n.item_id, ...vals], tx);
    else await q(`insert into pedido_items(pedido_id, producto_id, tamano_id, masa_id, cantidad, descripcion, precio_unitario_centavos, total_centavos, extras, notas, codigo_externo, formula, costo_centavos, iva_codigo)
                  values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, [pedidoId, ...vals], tx);
  }

  // ── pago: lo cobrado no cambia; se recalcula el saldo ──
  const s = await q1<{ cobrado: string }>("select cobrado_neto_centavos cobrado from pedido_saldos where pedido_id=$1", [pedidoId], tx);
  const cobrado = Number(s?.cobrado ?? 0);
  let estadoPago = e.estado_pago;
  if (cobrado > 0 && total > cobrado && estadoPago === "pagado") estadoPago = "pendiente";
  if (cobrado > 0 && total <= cobrado && estadoPago === "pendiente") estadoPago = "pagado";
  if (total === 0 && cobrado === 0) estadoPago = "sin_cobro";
  if (estadoPago === "sin_cobro" && total > 0) estadoPago = "pendiente";
  if (e.estado_pago === "por_verificar") advertencias.push(`El cliente avisó una transferencia por el total anterior ($${(totalAnterior / 100).toFixed(2)}). Al verificar, el abono debe coincidir con el total nuevo ($${(total / 100).toFixed(2)}).`);
  const saldo = total - cobrado;
  if (saldo > 0 && cobrado > 0) advertencias.push(`Diferencia pendiente de cobro: $${(saldo / 100).toFixed(2)}.`);
  if (saldo < 0) advertencias.push(`Saldo a favor del cliente: $${(-saldo / 100).toFixed(2)}. Regístralo como devolución de dinero en caja.`);
  await q(`update pedidos set subtotal_centavos=$2, descuento_centavos=$3, total_centavos=$4, notas=$5, estado_pago=$6, revision=$7,
             revision_cocina = case when comanda_emitida_en is null then $7 else revision_cocina end, version=version+1 where id=$1`,
    [pedidoId, subtotal, descuento, total, notasPedido, estadoPago, revision], tx);

  // ── avisos: KDS en vivo (NOTIFY), impresora de cocina, historial y bitácora ──
  const resumen = cambios.map((c) => `${c.tipo === "agregado" ? "+" : c.tipo === "retirado" ? "−" : "~"} ${c.descripcion}`).join(" · ");
  await evento(tx, pedidoId, "modificado", actor, null, null, `Versión ${revision}: ${resumen} · total ${(totalAnterior / 100).toFixed(2)} → ${(total / 100).toFixed(2)} USD · ${motivo}`);
  if (enCocina) {
    const com = await q1<{ id: string }>("select id from comandas where pedido_id=$1", [pedidoId], tx);
    const pd = await q1<{ mesa: string | null }>("select mesa from pedidos where id=$1", [pedidoId], tx);
    if (com) await encolarModificacion(tx, com.id, pedidoId, revision, textoModificacion({ numero: p.numero, canal: p.canal, modalidad: p.modalidad, mesa: pd?.mesa ?? null, revision, motivo, cambios }, new Date()));
  }
  await auditar(tx, actor, "pedido.editar", "pedido", pedidoId, { revision, cambios, total_anterior: totalAnterior, total, diferencia: total - totalAnterior, en_cocina: enCocina, insumos });
  return { revision, cambios, total_centavos: total, diferencia_centavos: total - totalAnterior, saldo_centavos: saldo, estado_pago: estadoPago, advertencias };
}

/** Cocina confirma que leyó la modificación: el aviso deja de destacarse en el KDS. */
export async function confirmarModificacion(tx: Tx, actor: Actor, pedidoId: string) {
  exigir(actor, "cocina.operar");
  const p = await q1<{ revision: number; revision_cocina: number }>("select revision, revision_cocina from pedidos where id=$1 for update", [pedidoId], tx);
  if (!p) throw falla("NO_ENCONTRADO", "Pedido no encontrado.");
  if (p.revision_cocina >= p.revision) return { revision: p.revision };
  await q("update pedidos set revision_cocina = revision, version = version + 1 where id=$1", [pedidoId], tx);
  await evento(tx, pedidoId, "modificacion_leida", actor, null, null, `Cocina confirmó la versión ${p.revision}`);
  await auditar(tx, actor, "pedido.modificacion_leida", "pedido", pedidoId, { revision: p.revision });
  return { revision: p.revision };
}

export async function versionesPedido(pedidoId: string, tx?: Tx) {
  return q("select revision, en, actor, motivo, estado_pedido, items, totales, cambios, diferencia_centavos, insumos from pedido_versiones where pedido_id=$1 order by revision", [pedidoId], tx);
}
