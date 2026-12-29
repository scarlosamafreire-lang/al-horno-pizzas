// Motor único de pedidos: los cuatro canales (mostrador, WhatsApp, PedidosYa, Uber Eats) y las cuatro modalidades
// (para llevar, servir, retirar, domicilio) entran por aquí. Estados independientes de pedido, pago, documento
// fiscal e impresión. Precios, descuentos y disponibilidad se calculan en el servidor; ningún estado avanza por reloj.
import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { q, q1, type Tx } from "./db";
import { falla, ErrorDominio } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { leerConfig } from "./config";
import { formulaUnidad, costoConsumo, r3, type CacheRecetas, type Consumo, type Modalidad } from "./recetas";
import { reservar, liberarReservas, consumirReservas } from "./inventario";
import { encolarComanda } from "./impresion";
import { puede, type Actor } from "./seguridad/permisos";

export type Canal = "mostrador" | "whatsapp" | "pedidosya" | "ubereats";
export const CANALES: Canal[] = ["mostrador", "whatsapp", "pedidosya", "ubereats"];
export const MODALIDADES: Modalidad[] = ["para_llevar", "servir", "retirar", "domicilio"];
export const ETIQUETA_CANAL: Record<Canal, string> = { mostrador: "Mostrador", whatsapp: "WhatsApp", pedidosya: "PedidosYa", ubereats: "Uber Eats" };
export const ETIQUETA_MODALIDAD: Record<Modalidad, string> = { para_llevar: "Para llevar", servir: "Para servir", retirar: "Para retirar", domicilio: "A domicilio" };
export const CIERRE_DE: Record<Modalidad, string> = { para_llevar: "entregado_mostrador", servir: "servido", retirar: "retirado", domicilio: "entregado_domicilio" };

export type ItemEntrada = { producto_id: string; tamano_id?: string | null; masa_id?: string | null; extras?: string[]; incluidos?: string[]; cantidad: number; notas?: string; codigo_externo?: string | null };

export type LineaCotizada = {
  producto_id: string; tamano_id: string | null; masa_id: string | null; cantidad: number; descripcion: string; notas: string;
  precio_unitario_centavos: number; total_centavos: number; iva_codigo: string; codigo_externo: string | null;
  extras: { extra_id: string; codigo: string; nombre: string; precio_centavos: number; incluido?: boolean }[];
  formula: { insumo_id: string; cantidad: number }[]; versiones: string[]; faltantes: string[]; costo_centavos: number | null;
};

/** Precio y fórmula de cada línea, validados contra el catálogo vigente. */
export async function cotizar(tx: Tx, items: ItemEntrada[], modalidad: Modalidad): Promise<LineaCotizada[]> {
  if (!Array.isArray(items) || !items.length) throw falla("VALIDACION", "El pedido no tiene productos.");
  if (items.length > 40) throw falla("VALIDACION", "Demasiadas líneas en un pedido.");
  const cache: CacheRecetas = new Map();
  const lineas: LineaCotizada[] = [];
  for (const it of items) {
    const cantidad = Number(it.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) throw falla("VALIDACION", "Cantidad no válida (1 a 50).");
    // identificadores con formato válido: un valor mal formado es un error de validación, no un error interno
    const esUuid = (x: unknown) => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
    if (![...(it.extras ?? []), ...(it.incluidos ?? [])].every(esUuid)) throw falla("VALIDACION", "Ingrediente o extra con formato no válido.");
    if (!esUuid(it.producto_id) || (it.tamano_id != null && !esUuid(it.tamano_id)) || (it.masa_id != null && !esUuid(it.masa_id))) throw falla("VALIDACION", "Producto, tamaño o masa con formato no válido.");
    const p = await q1<{ id: string; nombre: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean; activo: boolean; iva_codigo: string; ingredientes_incluidos: number }>("select * from productos where id=$1", [it.producto_id], tx);
    if (!p || !p.activo) throw falla("VALIDACION", "Producto no disponible.");
    const tamanoId = p.usa_tamano ? it.tamano_id ?? null : null;
    if (p.usa_tamano && !tamanoId) throw falla("VALIDACION", `Elige el tamaño de ${p.nombre}.`);
    const precio = await q1<{ precio_centavos: string }>("select precio_centavos from precios where producto_id=$1 and tamano_id is not distinct from $2", [p.id, tamanoId], tx);
    if (!precio) throw falla("VALIDACION", `${p.nombre} no tiene precio para ese tamaño.`);
    const tam = tamanoId ? await q1<{ nombre: string }>("select nombre from tamanos where id=$1", [tamanoId], tx) : null;
    let masaId: string | null = null, masaNombre = "";
    if (p.usa_masa) {
      const m = it.masa_id ? await q1<{ id: string; nombre: string; activa: boolean }>("select * from masas where id=$1", [it.masa_id], tx)
        : await q1<{ id: string; nombre: string; activa: boolean }>("select * from masas where activa order by codigo limit 1", [], tx);
      if (!m || !m.activa) throw falla("VALIDACION", "Masa no disponible.");
      masaId = m.id; masaNombre = m.nombre;
    } else if (it.masa_id) throw falla("VALIDACION", `${p.nombre} no lleva masa.`);
    const extrasIds = [...new Set(it.extras ?? [])];
    if (extrasIds.length && !p.admite_extras) throw falla("VALIDACION", `${p.nombre} no admite extras.`);
    if (extrasIds.length > 8) throw falla("VALIDACION", "Máximo 8 extras por pizza.");
    const extras: LineaCotizada["extras"] = [];
    // ingredientes incluidos en el precio («Crea tu pizza: 2 ingredientes a elección»): exactamente los que indica el producto
    const incluidosIds = [...new Set(it.incluidos ?? [])];
    const n = Number(p.ingredientes_incluidos ?? 0);
    if (n > 0 && incluidosIds.length !== n) throw falla("VALIDACION", `${p.nombre}: elige ${n} ingrediente${n === 1 ? "" : "s"} incluido${n === 1 ? "" : "s"} (distintos).`);
    if (n === 0 && incluidosIds.length) throw falla("VALIDACION", `${p.nombre} no tiene ingredientes incluidos.`);
    for (const eid of incluidosIds) {
      const e = await q1<{ id: string; codigo: string; nombre: string; activo: boolean; precio_centavos: string | null }>(
        "select e.*, ep.precio_centavos from extras e left join extra_precios ep on ep.extra_id = e.id and ep.tamano_id = $2 where e.id=$1", [eid, tamanoId], tx);
      if (!e || !e.activo || e.precio_centavos == null) throw falla("VALIDACION", "Ingrediente no disponible para ese tamaño.");
      extras.push({ extra_id: e.id, codigo: e.codigo, nombre: e.nombre, precio_centavos: 0, incluido: true });
    }
    for (const eid of extrasIds) {
      const e = await q1<{ id: string; codigo: string; nombre: string; activo: boolean; precio_centavos: string | null }>(
        "select e.*, ep.precio_centavos from extras e left join extra_precios ep on ep.extra_id = e.id and ep.tamano_id = $2 where e.id=$1", [eid, tamanoId], tx);
      if (!e || !e.activo || e.precio_centavos == null) throw falla("VALIDACION", "Extra no disponible para ese tamaño.");
      extras.push({ extra_id: e.id, codigo: e.codigo, nombre: e.nombre, precio_centavos: Number(e.precio_centavos) });
    }
    const unit = Number(precio.precio_centavos) + extras.reduce((t, e) => t + e.precio_centavos, 0);
    const f = await formulaUnidad(tx, { producto_id: p.id, tamano_id: tamanoId, masa_id: masaId, extras: [...incluidosIds, ...extrasIds], modalidad }, cache);
    const consumoLinea: Consumo = new Map([...f.consumo].map(([k, v]) => [k, r3(v * cantidad)]));
    const costoUnidad = await costoConsumo(tx, f.consumo);
    const conIncluidos = extras.filter((e) => e.incluido).map((e) => e.nombre.toLowerCase());
    const descripcion = [p.nombre, tam?.nombre, masaNombre && `masa ${masaNombre.toLowerCase()}`, conIncluidos.length && `con ${conIncluidos.length > 1 ? `${conIncluidos.slice(0, -1).join(", ")} y ${conIncluidos.at(-1)}` : conIncluidos[0]}`].filter(Boolean).join(" · ");
    lineas.push({
      producto_id: p.id, tamano_id: tamanoId, masa_id: masaId, cantidad, descripcion, notas: (it.notas ?? "").trim().slice(0, 200),
      precio_unitario_centavos: unit, total_centavos: unit * cantidad, iva_codigo: p.iva_codigo, codigo_externo: it.codigo_externo ?? null,
      extras, formula: [...consumoLinea].map(([insumo_id, c]) => ({ insumo_id, cantidad: c })), versiones: f.versiones, faltantes: f.faltantes,
      costo_centavos: costoUnidad == null ? null : Math.round(costoUnidad * cantidad * 1e6) / 1e6,
    });
  }
  return lineas;
}

export function consumoTotal(lineas: LineaCotizada[]): Consumo {
  const c: Consumo = new Map();
  for (const l of lineas) for (const f of l.formula) c.set(f.insumo_id, r3((c.get(f.insumo_id) ?? 0) + f.cantidad));
  return c;
}

export const hashTracker = (t: string) => createHash("sha256").update(t).digest("hex");

export type EntradaPedido = {
  canal: Canal; modalidad: Modalidad; items: ItemEntrada[];
  cliente_id?: string | null; nombre_cliente?: string | null; mesa?: string | null; direccion_entrega?: string | null; referencia_entrega?: string | null;
  referencia_retiro?: string | null; hora_pactada?: string | null; notas?: string | null;
  promocion_codigo?: string | null; descuento_manual_centavos?: number | null;
  local_externo?: string | null; id_externo?: string | null; ingreso_manual?: boolean;
  externo?: { total_centavos?: number; descuento_centavos?: number; descuento_financiado_por?: "local" | "plataforma"; pagado?: boolean; mapeo_incompleto?: boolean; envio_centavos?: number };
  enviar_a_cocina?: boolean; clave_idempotencia?: string | null;
  /** Valor del domicilio que indica caja en este pedido (centavos, IVA incluido). Si no viene, se usa el de Configuración. */
  envio_centavos?: number | null;
};

/** Valor mínimo del domicilio cuando se cobra (centavos). Un domicilio sin costo se registra como 0 y se marca expresamente. */
export const DOMICILIO_MINIMO = 150;

export type ResultadoPedido = { id: string; numero: number; duplicado: boolean; tracker_token: string | null; advertencias: string[] };

export async function evento(tx: Tx, pedidoId: string, tipo: string, actor: Actor, de: string | null = null, a: string | null = null, detalle = "") {
  await q("insert into pedido_eventos(pedido_id, tipo, de, a, usuario_id, actor, detalle) values ($1,$2,$3,$4,$5,$6,$7)",
    [pedidoId, tipo, de, a, actor.usuarioId, `${actor.tipo}:${actor.nombre}`, detalle.slice(0, 500)], tx);
  await q("select pg_notify('ahp_pedidos', $1)", [pedidoId], tx);
}

function permisoCreacion(actor: Actor, e: EntradaPedido) {
  if (actor.tipo === "sistema") return;
  if (e.canal === "mostrador") return exigir(actor, "pos.vender");
  if (e.canal === "whatsapp") { if (actor.tipo === "bot") return; return exigir(actor, "pos.vender"); }
  // marketplaces: integración (simulador o adaptador) o registro manual de contingencia
  if (actor.tipo === "integracion") return;
  if (!e.ingreso_manual) throw falla("VALIDACION", "Un pedido de plataforma ingresado a mano debe marcarse como ingreso manual de contingencia.");
  return exigir(actor, "pedidos.gestionar");
}

export async function crearPedido(tx: PoolClient, actor: Actor, e: EntradaPedido): Promise<ResultadoPedido> {
  if (!CANALES.includes(e.canal)) throw falla("VALIDACION", "Canal no válido.");
  if (!MODALIDADES.includes(e.modalidad)) throw falla("VALIDACION", "Modalidad no válida.");
  permisoCreacion(actor, e);
  const externo = e.canal === "pedidosya" || e.canal === "ubereats";
  const advertencias: string[] = [];

  if (e.clave_idempotencia) {
    const ya = await q1<{ id: string; numero: number }>("select id, numero from pedidos where clave_idempotencia=$1", [e.clave_idempotencia], tx);
    if (ya) return { id: ya.id, numero: ya.numero, duplicado: true, tracker_token: null, advertencias: ["Solicitud repetida: se devolvió el pedido ya registrado."] };
  }
  if (externo) {
    if (!e.id_externo || !/^[\w.:-]{1,80}$/.test(e.id_externo)) throw falla("VALIDACION", "Identificador externo requerido.");
    const ya = await q1<{ id: string; numero: number }>("select id, numero from pedidos where canal=$1 and local_externo is not distinct from $2 and id_externo=$3", [e.canal, e.local_externo ?? null, e.id_externo], tx);
    if (ya) {
      if (e.ingreso_manual) throw falla("CONFLICTO", `Ese pedido de ${ETIQUETA_CANAL[e.canal]} ya está registrado como #${ya.numero}.`, { pedido_id: ya.id });
      return { id: ya.id, numero: ya.numero, duplicado: true, tracker_token: null, advertencias: ["Pedido externo repetido: no se duplicó."] };
    }
  } else if (e.id_externo) throw falla("VALIDACION", "Solo los pedidos de plataforma llevan identificador externo.");

  if (e.modalidad === "servir" && !e.mesa?.trim()) throw falla("VALIDACION", "Indica la mesa o referencia de servicio.");
  if (e.modalidad === "servir" && e.canal !== "mostrador") throw falla("VALIDACION", "Para servir en el local solo aplica a pedidos de mostrador.");
  if (e.modalidad === "domicilio" && !externo && !e.direccion_entrega?.trim()) throw falla("VALIDACION", "Un pedido a domicilio requiere dirección.");
  if (e.canal === "whatsapp" && e.modalidad === "para_llevar") throw falla("VALIDACION", "Un pedido por WhatsApp es para retirar o a domicilio (para llevar es en el local).");
  const horaPactada = e.hora_pactada ? new Date(e.hora_pactada) : null;
  if (horaPactada && Number.isNaN(horaPactada.getTime())) throw falla("VALIDACION", "Hora pactada no válida.");

  const cfg = await leerConfig(tx);
  const mapeoIncompleto = Boolean(e.externo?.mapeo_incompleto);
  const lineas = mapeoIncompleto ? [] : await cotizar(tx, e.items, e.modalidad);
  const faltantes = lineas.flatMap((l) => l.faltantes);
  if (faltantes.length && !externo) throw falla("VALIDACION", `No se puede vender: ${[...new Set(faltantes)].join(", ")} pendiente de aprobación.`);
  if (faltantes.length) advertencias.push("Fórmula pendiente en algún producto: no se puede aceptar hasta completarla.");

  const subtotal = lineas.reduce((t, l) => t + l.total_centavos, 0);
  let descuento = 0, promocionId: string | null = null, financiado: "local" | "plataforma" | null = null;
  if (e.promocion_codigo) {
    const p = await q1<{ id: string; tipo: string; valor: string; minimo_centavos: string }>(
      `update promociones set usos = usos + 1 where codigo = upper($1) and activa and current_date between inicia_en and termina_en
       and (usos_maximos is null or usos < usos_maximos) and minimo_centavos <= $2 returning id, tipo, valor, minimo_centavos`, [e.promocion_codigo.trim(), subtotal], tx);
    if (!p) throw falla("VALIDACION", "Cupón no válido, vencido, agotado o sin el mínimo de compra.");
    descuento = p.tipo === "porcentaje" ? Math.round((subtotal * Number(p.valor)) / 100) : Math.min(Number(p.valor), subtotal);
    promocionId = p.id; financiado = "local";
  }
  if (e.descuento_manual_centavos) {
    exigir(actor, "descuentos.manual");
    if (promocionId) throw falla("VALIDACION", "No se combinan cupón y descuento manual.");
    const d = Math.round(Number(e.descuento_manual_centavos));
    if (!(d > 0 && d <= subtotal)) throw falla("VALIDACION", "Descuento manual fuera de rango.");
    descuento = d; financiado = "local";
  }
  if (e.envio_centavos != null) {
    const v = Number(e.envio_centavos);
    if (e.modalidad !== "domicilio" || externo) throw falla("VALIDACION", "El valor del domicilio solo aplica a pedidos a domicilio propios.");
    if (!Number.isInteger(v) || (v !== 0 && v < DOMICILIO_MINIMO) || v > 5000) throw falla("VALIDACION", "Valor del domicilio: desde $1,50 hasta $50,00 (o marcar «Domicilio sin costo»).");
  }
  let envio = e.modalidad === "domicilio" && !externo ? (e.envio_centavos != null ? Number(e.envio_centavos) : cfg.envio_centavos) : 0;
  let total = subtotal - descuento + envio;
  if (externo && e.externo) {
    // importes reportados por la plataforma (fuente oficial de lo cobrado al cliente); se registra si difieren del catálogo
    if (e.externo.descuento_centavos != null) { descuento = Math.max(0, Math.round(e.externo.descuento_centavos)); financiado = e.externo.descuento_financiado_por ?? null; }
    if (e.externo.envio_centavos != null) envio = Math.max(0, Math.round(e.externo.envio_centavos));
    const calc = subtotal - descuento + envio;
    if (e.externo.total_centavos != null && Math.round(e.externo.total_centavos) !== calc) advertencias.push(`Total informado por la plataforma ($${(e.externo.total_centavos / 100).toFixed(2)}) difiere del catálogo ($${(calc / 100).toFixed(2)}): revisar precios publicados.`);
    total = e.externo.total_centavos != null ? Math.max(0, Math.round(e.externo.total_centavos)) : calc;
  }
  if (total < 0) throw falla("VALIDACION", "Total negativo.");

  const estado = externo ? "recibido" : e.canal === "whatsapp" ? "pendiente_pago" : "confirmado";
  const estadoPago = externo ? (e.externo?.pagado === false ? "pendiente" : "pagado_plataforma") : total === 0 ? "sin_cobro" : "pendiente";
  const conTracker = !externo;
  const token = conTracker ? randomBytes(24).toString("base64url") : null;
  const reservaExpira = e.canal === "whatsapp" ? new Date(Date.now() + cfg.reserva_minutos * 60_000) : null;

  const ped = await q1<{ id: string; numero: number }>(
    `insert into pedidos(canal, modalidad, estado, estado_pago, mesa, referencia_retiro, hora_pactada, cliente_id, nombre_cliente, direccion_entrega, referencia_entrega, notas,
       local_externo, id_externo, ingreso_manual, mapeo_incompleto, subtotal_centavos, descuento_centavos, envio_centavos, total_centavos, descuento_financiado_por, promocion_id,
       reserva_expira_en, tracker_hash, creado_por, clave_idempotencia)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) returning id, numero`,
    [e.canal, e.modalidad, estado, estadoPago, e.mesa?.trim().slice(0, 30) || null, e.referencia_retiro?.trim().slice(0, 40) || null, horaPactada,
      e.cliente_id ?? null, e.nombre_cliente?.trim().slice(0, 60) || null, e.direccion_entrega?.trim().slice(0, 300) || null, e.referencia_entrega?.trim().slice(0, 200) || null,
      (e.notas ?? "").trim().slice(0, 300), externo ? e.local_externo ?? null : null, externo ? e.id_externo : null, Boolean(e.ingreso_manual), mapeoIncompleto,
      subtotal, descuento, envio, total, financiado, promocionId, reservaExpira, token ? hashTracker(token) : null, actor.usuarioId, e.clave_idempotencia ?? null], tx);
  const pedidoId = ped!.id;
  for (const l of lineas) {
    await q(`insert into pedido_items(pedido_id, producto_id, tamano_id, masa_id, cantidad, descripcion, precio_unitario_centavos, total_centavos, extras, notas, codigo_externo, formula, costo_centavos, iva_codigo)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [pedidoId, l.producto_id, l.tamano_id, l.masa_id, l.cantidad, l.descripcion, l.precio_unitario_centavos, l.total_centavos, JSON.stringify(l.extras), l.notas,
        l.codigo_externo, JSON.stringify(l.formula.map((f) => ({ ...f, versiones: l.versiones }))), l.costo_centavos, l.iva_codigo], tx);
  }
  await evento(tx, pedidoId, "creado", actor, null, estado, `${ETIQUETA_CANAL[e.canal]} · ${ETIQUETA_MODALIDAD[e.modalidad]}${e.ingreso_manual ? " · ingreso manual de contingencia" : ""}`);

  // reservas de insumos: un pedido externo sin stock o sin mapeo queda registrado con alerta (existe en la plataforma)
  if (lineas.length && !faltantes.length) {
    if (externo) {
      await tx.query("savepoint reserva");
      try { await reservar(tx, pedidoId, consumoTotal(lineas), null); await tx.query("release savepoint reserva"); }
      catch (err) {
        await tx.query("rollback to savepoint reserva");
        if (!(err instanceof ErrorDominio && err.codigo === "STOCK")) throw err;
        advertencias.push(`Sin stock para aceptar: ${err.message}`);
        await evento(tx, pedidoId, "alerta_stock", actor, null, null, err.message);
      }
    } else await reservar(tx, pedidoId, consumoTotal(lineas), reservaExpira);
  }
  if (mapeoIncompleto) { advertencias.push("Mapeo incompleto de productos externos: completar antes de aceptar."); await evento(tx, pedidoId, "alerta_mapeo", actor, null, null, "Códigos externos sin mapear"); }
  if (e.cliente_id) await q("select 1 from clientes where id=$1", [e.cliente_id], tx);
  await auditar(tx, actor, "pedido.crear", "pedido", pedidoId, { canal: e.canal, modalidad: e.modalidad, total, numero: ped!.numero });

  if (e.canal === "mostrador" && e.enviar_a_cocina !== false) await emitirComanda(tx, actor, pedidoId);
  return { id: pedidoId, numero: ped!.numero, duplicado: false, tracker_token: token, advertencias };
}

type FilaPedido = {
  id: string; numero: number; canal: Canal; modalidad: Modalidad; estado: string; estado_pago: string; estado_fiscal: string; version: number;
  comanda_emitida_en: Date | null; mapeo_incompleto: boolean; total_centavos: string; mesa: string | null; referencia_retiro: string | null; notas: string;
  reserva_expira_en: Date | null; hora_pactada: Date | null; nombre_cliente: string | null; id_externo: string | null;
};

export async function bloquearPedido(tx: Tx, id: string, versionEsperada?: number): Promise<FilaPedido> {
  const p = await q1<FilaPedido>("select * from pedidos where id=$1 for update", [id], tx);
  if (!p) throw falla("NO_ENCONTRADO", "Pedido no encontrado.");
  if (versionEsperada != null && p.version !== versionEsperada) throw falla("CONFLICTO", "El pedido cambió en otra pantalla. Actualiza y vuelve a intentar.", { version: p.version });
  return p;
}

async function cambiarEstado(tx: Tx, p: FilaPedido, nuevo: string, actor: Actor, extraSql = "", extraParams: unknown[] = [], detalle = "") {
  await q(`update pedidos set estado=$2, version=version+1 ${extraSql} where id=$1`, [p.id, nuevo, ...extraParams], tx);
  await evento(tx, p.id, "estado", actor, p.estado, nuevo, detalle);
  await auditar(tx, actor, `pedido.${nuevo}`, "pedido", p.id, { de: p.estado, a: nuevo, detalle });
}

/** ETA según carga de cocina: base configurada + minutos extra por cada tanda de pedidos activos sobre la capacidad. */
async function calcularEta(tx: Tx) {
  const cfg = await leerConfig(tx);
  const act = await q1<{ n: string }>("select count(*) n from pedidos where estado in ('en_preparacion','en_horno')", [], tx);
  const extra = Math.floor(Number(act?.n ?? 0) / Math.max(1, cfg.capacidad_pedidos_simultaneos)) * cfg.minutos_extra_por_carga;
  return { min: cfg.tiempo_preparacion_min + extra, max: cfg.tiempo_preparacion_max + extra };
}

/**
 * Libera el pedido a producción: UNA comanda lógica (UNIQUE en la base), consumo atómico de la fórmula congelada,
 * cronómetro estimado y trabajo de impresión de cocina. Si algo falla, nada de esto ocurre.
 */
export async function emitirComanda(tx: PoolClient, actor: Actor, pedidoId: string) {
  if (actor.tipo === "usuario" && !puede(actor, "pos.vender") && !puede(actor, "caja.verificar_transferencias")) exigir(actor, "pedidos.gestionar");
  const p = await bloquearPedido(tx, pedidoId);
  if (p.comanda_emitida_en) throw falla("ESTADO", `El pedido #${p.numero} ya tiene comanda emitida.`);
  if (p.estado !== "confirmado") throw falla("ESTADO", "Solo se libera a cocina un pedido confirmado.");
  if (p.canal === "whatsapp" && p.estado_pago !== "pagado") throw falla("ESTADO", "Pedido por WhatsApp: caja debe verificar el abono bancario antes de emitir la comanda.");
  if (p.mapeo_incompleto) throw falla("ESTADO", "Mapeo de productos incompleto.");
  const items = await q<{ id: string; cantidad: number; descripcion: string; extras: { nombre: string; incluido?: boolean }[]; notas: string; formula: { insumo_id: string; cantidad: number }[] }>(
    "select id, cantidad, descripcion, extras, notas, formula from pedido_items where pedido_id=$1 order by id", [pedidoId], tx);
  // reserva vencida (pago tardío) o pedido externo sin reserva: se vuelve a reservar con la fórmula congelada
  const activas = await q1<{ n: string }>("select count(*) n from reservas where pedido_id=$1 and estado='activa'", [pedidoId], tx);
  if (!Number(activas?.n)) {
    const c: Consumo = new Map();
    for (const it of items) for (const f of it.formula) c.set(f.insumo_id, r3((c.get(f.insumo_id) ?? 0) + Number(f.cantidad)));
    if (c.size) await reservar(tx, pedidoId, c, null);
  }
  const consumo = await consumirReservas(tx, pedidoId, actor.usuarioId);
  const eta = await calcularEta(tx);
  const contenido = {
    numero: p.numero, canal: p.canal, modalidad: p.modalidad, mesa: p.mesa, referencia_retiro: p.referencia_retiro, hora_pactada: p.hora_pactada,
    id_externo: p.id_externo, notas: p.notas, items: items.map((i) => ({ cantidad: i.cantidad, descripcion: i.descripcion, extras: (i.extras ?? []).filter((x) => !x.incluido).map((x) => x.nombre), notas: i.notas })),
  };
  const com = await q1<{ id: string; emitida_en: Date }>("insert into comandas(pedido_id, numero, emitida_por, contenido) values ($1,$2,$3,$4) returning id, emitida_en", [pedidoId, p.numero, actor.usuarioId, JSON.stringify(contenido)], tx);
  await cambiarEstado(tx, p, "en_preparacion", actor, ", comanda_emitida_en = $3, eta_min = $4, eta_max = $5, reserva_expira_en = null", [com!.emitida_en, eta.min, eta.max],
    `Comanda emitida · ETA ${eta.min}–${eta.max} min · costo real de insumos ${(consumo.costo_centavos / 100).toFixed(2)} USD`);
  await encolarComanda(tx, com!.id, pedidoId, contenido);
  return { comanda_id: com!.id, eta };
}

const SIGUIENTE: Record<string, { desde: string[]; permiso: "cocina.operar" | "despacho.operar" }> = {
  en_horno: { desde: ["en_preparacion"], permiso: "cocina.operar" },
  listo: { desde: ["en_preparacion", "en_horno"], permiso: "cocina.operar" },
};

export async function avanzarCocina(tx: Tx, actor: Actor, pedidoId: string, a: "en_horno" | "listo", version?: number) {
  const regla = SIGUIENTE[a];
  exigir(actor, regla.permiso);
  const p = await bloquearPedido(tx, pedidoId, version);
  if (!regla.desde.includes(p.estado)) throw falla("ESTADO", `No se puede pasar de "${p.estado}" a "${a}".`);
  // AHP-004: un pedido modificado en cocina no sale como «listo» hasta que cocina confirme que leyó el cambio
  if (a === "listo") {
    const r = await q1<{ pendiente: boolean }>("select revision > revision_cocina pendiente from pedidos where id=$1", [pedidoId], tx);
    if (r?.pendiente) throw falla("CONFLICTO", "El pedido tiene una modificación sin confirmar en cocina: revisa el cambio y pulsa «Enterado».");
  }
  await cambiarEstado(tx, p, a, actor, a === "en_horno" ? ", horno_en = now()" : ", listo_en = now()");
}

/** Cierre según modalidad. Domicilio: despachar (en camino) y luego confirmar con evidencia. */
export async function cerrarPedido(tx: Tx, actor: Actor, pedidoId: string, accion: "entregar_mostrador" | "servir" | "retirar" | "despachar" | "confirmar_entrega", d: { repartidor?: string; evidencia?: string; version?: number } = {}) {
  if (actor.tipo === "usuario" && !puede(actor, "despacho.operar")) exigir(actor, "pedidos.gestionar");
  const p = await bloquearPedido(tx, pedidoId, d.version);
  const esperado: Record<string, Modalidad> = { entregar_mostrador: "para_llevar", servir: "servir", retirar: "retirar", despachar: "domicilio", confirmar_entrega: "domicilio" };
  if (esperado[accion] !== p.modalidad) throw falla("ESTADO", `Esa acción no corresponde a un pedido ${ETIQUETA_MODALIDAD[p.modalidad].toLowerCase()}.`);
  if (accion === "despachar") {
    if (p.estado !== "listo") throw falla("ESTADO", "Solo se despacha un pedido listo.");
    const rep = d.repartidor?.trim();
    if (!rep || rep.length < 2) throw falla("VALIDACION", "Indica el responsable del reparto (repartidor propio o de la plataforma).");
    return cambiarEstado(tx, p, "en_camino", actor, ", despachado_en = now(), repartidor = $3", [rep.slice(0, 80)], `Entregado a ${rep}`);
  }
  if (accion === "confirmar_entrega") {
    if (p.estado !== "en_camino") throw falla("ESTADO", "Primero se despacha el pedido.");
    const ev = d.evidencia?.trim();
    if (!ev || ev.length < 4) throw falla("VALIDACION", "La entrega a domicilio solo se confirma con evidencia (quién recibió, código o confirmación de la plataforma).");
    return cambiarEstado(tx, p, "finalizado", actor, ", cierre = 'entregado_domicilio', finalizado_en = now(), evidencia_entrega = $3", [ev.slice(0, 200)], `Evidencia: ${ev}`);
  }
  if (p.estado !== "listo") throw falla("ESTADO", "El pedido aún no está listo.");
  await cambiarEstado(tx, p, "finalizado", actor, ", cierre = $3, finalizado_en = now()", [CIERRE_DE[p.modalidad]]);
}

/**
 * Cancelación. Antes de la comanda libera reservas. Después, el consumo ya ocurrió: los insumos se registran como merma
 * de cancelación; solo una recuperación física verificada (función aparte) devuelve existencias.
 */
export async function cancelarPedido(tx: Tx, actor: Actor, pedidoId: string, motivo: string, version?: number) {
  exigir(actor, "pedidos.cancelar");
  if (!motivo || motivo.trim().length < 4) throw falla("VALIDACION", "Indica el motivo de la cancelación.");
  const p = await bloquearPedido(tx, pedidoId, version);
  if (["finalizado", "cancelado"].includes(p.estado)) throw falla("ESTADO", "El pedido ya está cerrado.");
  const advertencias: string[] = [];
  if (p.comanda_emitida_en) {
    exigir(actor, "pedidos.cancelar_produccion");
    const consumos = await q<{ insumo_id: string; cantidad: string; costo: string }>(
      "select insumo_id, -sum(cantidad) cantidad, sum(-cantidad * coalesce(costo_unitario,0)) costo from kardex where pedido_id=$1 and tipo='consumo' group by insumo_id", [pedidoId], tx);
    for (const c of consumos) {
      await q("insert into mermas(insumo_id, cantidad, costo_centavos, origen, motivo, pedido_id, usuario_id) values ($1,$2,$3,'cancelacion',$4,$5,$6)",
        [c.insumo_id, c.cantidad, c.costo, `Cancelación #${p.numero}: ${motivo.trim()}`.slice(0, 200), pedidoId, actor.usuarioId], tx);
    }
    advertencias.push("Los insumos ya consumidos quedan como merma; registra una recuperación solo si se verificó físicamente.");
  } else await liberarReservas(tx, pedidoId);
  if (["pagado", "pagado_plataforma"].includes(p.estado_pago)) advertencias.push("El pedido tenía pago registrado: gestiona el reembolso o la cancelación en la plataforma.");
  if (["emitido", "autorizado"].includes(p.estado_fiscal)) advertencias.push("Tiene comprobante emitido: corresponde nota de crédito, no se borra la factura.");
  await cambiarEstado(tx, p, "cancelado", actor, ", cancelado_en = now(), motivo_cancelacion = $3, reserva_expira_en = null", [motivo.trim().slice(0, 300)], motivo.trim());
  if (p.estado_fiscal === "pendiente") await q("update pedidos set estado_fiscal='no_requerido' where id=$1 and estado_pago in ('pendiente','sin_cobro')", [pedidoId], tx);
  return { advertencias };
}

/** Recuperación física verificada de un insumo de un pedido cancelado tras producción (p. ej. bebida sin abrir). */
export async function recuperarInsumo(tx: Tx, actor: Actor, pedidoId: string, insumoId: string, cantidad: number, verificacion: string) {
  exigir(actor, "inventario.ajustar");
  if (!verificacion || verificacion.trim().length < 5) throw falla("VALIDACION", "Describe la verificación física.");
  const p = await bloquearPedido(tx, pedidoId);
  if (p.estado !== "cancelado") throw falla("ESTADO", "Solo se recupera de pedidos cancelados.");
  const c = await q1<{ consumido: string; costo: string; recuperado: string }>(
    `select coalesce(-sum(cantidad) filter (where tipo='consumo'),0) consumido, coalesce(sum(cantidad) filter (where tipo='recuperacion'),0) recuperado,
            coalesce(sum(-cantidad*costo_unitario) filter (where tipo='consumo'),0) / nullif(-sum(cantidad) filter (where tipo='consumo'),0) costo
     from kardex where pedido_id=$1 and insumo_id=$2`, [pedidoId, insumoId], tx);
  const disponible = r3(Number(c?.consumido ?? 0) - Number(c?.recuperado ?? 0));
  if (!(cantidad > 0 && cantidad <= disponible)) throw falla("VALIDACION", `Se puede recuperar como máximo ${disponible}.`);
  const { entradaLote } = await import("./inventario");
  await entradaLote(tx, { insumo_id: insumoId, cantidad, costo_unitario: Number(c?.costo ?? 0), codigo: `REC-${p.numero}-${Date.now()}`, tipo: "recuperacion", motivo: `Recuperación verificada #${p.numero}: ${verificacion.trim()}`, usuario_id: actor.usuarioId, pedido_id: pedidoId });
  await auditar(tx, actor, "inventario.recuperacion", "pedido", pedidoId, { insumo_id: insumoId, cantidad, verificacion });
}

/** Vence reservas de pedidos por WhatsApp que siguen esperando transferencia. El pedido sigue abierto (pago tardío). */
export async function vencerReservas(tx: Tx, actor: Actor) {
  const ps = await q<{ id: string }>("select id from pedidos where estado='pendiente_pago' and reserva_expira_en < now() for update skip locked", [], tx);
  for (const p of ps) {
    const n = await liberarReservas(tx, p.id, "vencida");
    await q("update pedidos set reserva_expira_en = null, version = version + 1 where id=$1", [p.id], tx);
    if (n) await evento(tx, p.id, "reserva_vencida", actor, null, null, "Reserva de insumos vencida: al confirmar el pago se verificará de nuevo la disponibilidad.");
  }
  return ps.length;
}

/** Aceptación / rechazo de pedidos de plataforma (según las reglas de cada proveedor). */
export async function aceptarExterno(tx: PoolClient, actor: Actor, pedidoId: string, liberar = true) {
  if (actor.tipo === "usuario") exigir(actor, "pedidos.gestionar");
  const p = await bloquearPedido(tx, pedidoId);
  if (!["pedidosya", "ubereats"].includes(p.canal)) throw falla("ESTADO", "No es un pedido de plataforma.");
  if (p.estado !== "recibido") throw falla("ESTADO", "El pedido ya fue aceptado o cerrado.");
  if (p.mapeo_incompleto) throw falla("ESTADO", "Completa el mapeo de productos antes de aceptar.");
  const r = await q1<{ n: string }>("select count(*) n from reservas where pedido_id=$1 and estado='activa'", [pedidoId], tx);
  const items = await q1<{ n: string }>("select count(*) n from pedido_items where pedido_id=$1", [pedidoId], tx);
  if (!Number(r?.n) && Number(items?.n)) {
    const it = await q<{ formula: { insumo_id: string; cantidad: number }[] }>("select formula from pedido_items where pedido_id=$1", [pedidoId], tx);
    const c: Consumo = new Map();
    for (const i of it) for (const f of i.formula) c.set(f.insumo_id, r3((c.get(f.insumo_id) ?? 0) + Number(f.cantidad)));
    await reservar(tx, pedidoId, c, null); // lanza STOCK si sigue sin disponibilidad
  }
  await cambiarEstado(tx, p, "confirmado", actor, "", [], "Aceptado para la plataforma");
  if (liberar) return emitirComanda(tx, actor, pedidoId);
}

export async function rechazarExterno(tx: Tx, actor: Actor, pedidoId: string, motivo: string) {
  if (actor.tipo === "usuario") exigir(actor, "pedidos.gestionar");
  const p = await bloquearPedido(tx, pedidoId);
  if (p.estado !== "recibido") throw falla("ESTADO", "Solo se rechaza un pedido recibido sin aceptar.");
  await liberarReservas(tx, pedidoId);
  await cambiarEstado(tx, p, "cancelado", actor, ", cancelado_en = now(), motivo_cancelacion = $3, estado_fiscal = 'no_requerido'", [`Rechazado: ${motivo}`.slice(0, 300)], `Rechazado: ${motivo}`);
}

export async function revocarTracker(tx: Tx, actor: Actor, pedidoId: string) {
  exigir(actor, "pedidos.gestionar");
  await q("update pedidos set tracker_revocado_en = now() where id=$1", [pedidoId], tx);
  await auditar(tx, actor, "tracker.revocar", "pedido", pedidoId);
}

export async function nuevoTracker(tx: Tx, actor: Actor, pedidoId: string) {
  exigir(actor, "pedidos.gestionar");
  const p = await bloquearPedido(tx, pedidoId);
  if (["pedidosya", "ubereats"].includes(p.canal)) throw falla("VALIDACION", "El cliente de plataforma sigue su pedido en la plataforma.");
  const token = randomBytes(24).toString("base64url");
  await q("update pedidos set tracker_hash=$2, tracker_revocado_en=null where id=$1", [pedidoId, hashTracker(token)], tx);
  await auditar(tx, actor, "tracker.regenerar", "pedido", pedidoId);
  return token;
}
