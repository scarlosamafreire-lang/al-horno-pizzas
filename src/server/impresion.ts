// Cola persistente de impresión para DOS impresoras independientes:
//   · cocina → comandas (automáticas al emitir)
//   · caja   → tickets internos / precuentas ("SIN VALIDEZ TRIBUTARIA"), RIDE y cierres de caja
// Cada trabajo tiene clave única: la comanda original solo existe una vez; las copias exigen autorización y motivo
// y salen marcadas "COPIA". Un acuse perdido deja el trabajo en "incierto" (puede haberse impreso): no se reintenta
// solo, lo resuelve el operador. El adaptador real (agente local USB/red/ESC-POS) se elige con los equipos físicos.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import type { Actor } from "./seguridad/permisos";

const ETQ_CANAL: Record<string, string> = { mostrador: "MOSTRADOR", whatsapp: "WHATSAPP", pedidosya: "PEDIDOSYA", ubereats: "UBER EATS" };
const ETQ_MOD: Record<string, string> = { para_llevar: "PARA LLEVAR", servir: "PARA SERVIR", retirar: "PARA RETIRAR", domicilio: "A DOMICILIO" };

const linea = (ancho: number, c = "-") => c.repeat(ancho);
const centro = (t: string, ancho: number) => { const s = t.slice(0, ancho); const pad = Math.floor((ancho - s.length) / 2); return " ".repeat(pad) + s; };
const horaEc = (d: Date | string) => new Date(d).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", timeZone: "America/Guayaquil", hour12: false });
const fechaEc = (d: Date | string) => new Date(d).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil" });
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

type ContenidoComanda = { numero: number; canal: string; modalidad: string; mesa: string | null; referencia_retiro: string | null; hora_pactada: string | Date | null; id_externo: string | null; notas: string;
  items: { cantidad: number; descripcion: string; extras: string[]; notas: string }[] };

/** Texto de la comanda: sin precios ni datos personales (AHP-001 §4). */
export function textoComanda(c: ContenidoComanda, emitida: Date, ancho = 42, copia: number | null = null) {
  const out: string[] = [];
  if (copia) out.push(centro(`*** COPIA ${copia} — REIMPRESIÓN ***`, ancho));
  out.push(centro("COMANDA DE COCINA", ancho), linea(ancho, "="));
  out.push(`PEDIDO #${c.numero}`.padEnd(ancho - 5) + horaEc(emitida));
  out.push(`${ETQ_MOD[c.modalidad]} · ${ETQ_CANAL[c.canal]}`);
  if (c.mesa) out.push(`MESA / SERVICIO: ${c.mesa}`);
  if (c.referencia_retiro) out.push(`RETIRO: ${c.referencia_retiro}`);
  if (c.hora_pactada) out.push(`HORA PACTADA: ${horaEc(c.hora_pactada)}`);
  if (c.id_externo) out.push(`REF. PLATAFORMA: ${c.id_externo}`);
  out.push(linea(ancho));
  for (const it of c.items) {
    out.push(`${it.cantidad} x ${it.descripcion}`);
    for (const e of it.extras) out.push(`    + ${e}`);
    if (it.notas) out.push(`    >> ${it.notas}`);
  }
  if (c.notas) out.push(linea(ancho), `NOTA: ${c.notas}`);
  out.push(linea(ancho, "="));
  return out.join("\n");
}

export function textoTicket(p: { numero: number; canal: string; modalidad: string; creado_en: Date; mesa: string | null; items: { cantidad: number; descripcion: string; total_centavos: number; extras: { nombre: string }[] }[];
  subtotal_centavos: number; descuento_centavos: number; envio_centavos: number; total_centavos: number; pagos: { metodo: string; monto_centavos: number }[]; tracker_url?: string | null }, tipo: "ticket" | "precuenta", nombreComercial: string, ancho = 42, copia: number | null = null) {
  const out: string[] = [];
  if (copia) out.push(centro(`*** COPIA ${copia} ***`, ancho));
  out.push(centro(nombreComercial.toUpperCase(), ancho));
  out.push(centro(tipo === "precuenta" ? "PRECUENTA" : "TICKET INTERNO", ancho));
  out.push(centro("SIN VALIDEZ TRIBUTARIA", ancho), centro("NO REEMPLAZA A LA FACTURA", ancho), linea(ancho, "="));
  out.push(`Pedido #${p.numero}  ${fechaEc(p.creado_en)} ${horaEc(p.creado_en)}`);
  out.push(`${ETQ_MOD[p.modalidad]} · ${ETQ_CANAL[p.canal]}${p.mesa ? ` · Mesa ${p.mesa}` : ""}`, linea(ancho));
  const fila = (izq: string, der: string) => izq.slice(0, ancho - der.length - 1).padEnd(ancho - der.length) + der;
  for (const it of p.items) {
    out.push(fila(`${it.cantidad} ${it.descripcion}`, usd(it.total_centavos)));
    for (const e of it.extras) if (!(e as { incluido?: boolean }).incluido) out.push(`   + ${e.nombre}`);
  }
  out.push(linea(ancho), fila("Subtotal", usd(p.subtotal_centavos)));
  if (p.descuento_centavos) out.push(fila("Descuento", `-${usd(p.descuento_centavos)}`));
  if (p.envio_centavos) out.push(fila("Envío", usd(p.envio_centavos)));
  out.push(fila("TOTAL (IVA incluido)", usd(p.total_centavos)));
  for (const pg of p.pagos) out.push(fila(`  Pago ${pg.metodo}`, usd(pg.monto_centavos)));
  out.push(linea(ancho), "Este documento no reemplaza la factura", "electrónica autorizada por el SRI.");
  if (p.tracker_url) out.push("Sigue tu pedido:", p.tracker_url);
  return out.join("\n");
}

export async function encolarComanda(tx: Tx, comandaId: string, pedidoId: string, contenido: ContenidoComanda) {
  const imp = await q1<{ ancho_columnas: number }>("select ancho_columnas from impresoras where id='cocina'", [], tx);
  const texto = textoComanda(contenido, new Date(), imp?.ancho_columnas ?? 42);
  await q(`insert into trabajos_impresion(impresora_id, tipo, pedido_id, comanda_id, clave, contenido) values ('cocina','comanda',$1,$2,$3,$4)
           on conflict (clave) do nothing`, [pedidoId, comandaId, `comanda:${comandaId}:original`, texto], tx);
}

export type CambioComanda = { tipo: "agregado" | "retirado" | "modificado"; descripcion: string; antes?: string; despues?: string };

/** Aviso de MODIFICACIÓN para la impresora de cocina: solo lo que cambió, sin precios, con la versión del pedido. */
export function textoModificacion(c: { numero: number; canal: string; modalidad: string; mesa: string | null; revision: number; motivo: string; cambios: CambioComanda[] }, en: Date, ancho = 42) {
  const out: string[] = [centro("*** MODIFICACIÓN DE COMANDA ***", ancho), linea(ancho, "=")];
  out.push(`PEDIDO #${c.numero}  VERSIÓN ${c.revision}`.padEnd(ancho - 5) + horaEc(en));
  out.push(`${ETQ_MOD[c.modalidad]} · ${ETQ_CANAL[c.canal]}`);
  if (c.mesa) out.push(`MESA / SERVICIO: ${c.mesa}`);
  out.push(linea(ancho));
  const marca = { agregado: "+ AGREGAR", retirado: "- RETIRAR", modificado: "~ CAMBIAR" } as const;
  for (const x of c.cambios) {
    out.push(`${marca[x.tipo]}: ${x.descripcion}`);
    if (x.antes) out.push(`    antes:   ${x.antes}`);
    if (x.despues) out.push(`    ahora:   ${x.despues}`);
  }
  out.push(linea(ancho), `MOTIVO: ${c.motivo}`, linea(ancho, "="));
  return out.join("\n");
}

/** Encola el aviso de modificación (uno por versión; un reintento no lo duplica). */
export async function encolarModificacion(tx: Tx, comandaId: string, pedidoId: string, revision: number, texto: string) {
  await q(`insert into trabajos_impresion(impresora_id, tipo, pedido_id, comanda_id, clave, contenido) values ('cocina','comanda',$1,$2,$3,$4)
           on conflict (clave) do nothing`, [pedidoId, comandaId, `comanda:${comandaId}:v${revision}:original`, texto], tx);
}

export async function encolarCaja(tx: Tx, tipo: "ticket" | "precuenta" | "ride" | "cierre_caja", clave: string, contenido: string, pedidoId: string | null) {
  const r = await q1<{ id: string }>(`insert into trabajos_impresion(impresora_id, tipo, pedido_id, clave, contenido) values ('caja',$1,$2,$3,$4)
           on conflict (clave) do nothing returning id`, [tipo, pedidoId, clave, contenido], tx);
  return { id: r?.id ?? null, duplicado: !r };
}

/** Reimpresión autorizada: nuevo trabajo "COPIA n", nunca un pedido, consumo o cronómetro nuevo. */
export async function reimprimir(tx: Tx, actor: Actor, trabajoId: string, motivo: string) {
  exigir(actor, "impresion.reimprimir");
  if (!motivo || motivo.trim().length < 4) throw falla("VALIDACION", "Indica el motivo de la reimpresión.");
  const t = await q1<{ id: string; impresora_id: string; tipo: string; pedido_id: string | null; comanda_id: string | null; clave: string; contenido: string; es_copia: boolean }>(
    "select * from trabajos_impresion where id=$1 for update", [trabajoId], tx);
  if (!t) throw falla("NO_ENCONTRADO", "Trabajo de impresión no encontrado.");
  const base = t.es_copia ? t.clave.replace(/:copia:\d+$/, ":original") : t.clave;
  const n = await q1<{ n: number }>("select count(*)::int n from trabajos_impresion where clave like $1", [base.replace(/:original$/, ":copia:%")], tx);
  const copia = (n?.n ?? 0) + 1;
  let contenido = t.contenido.replace(/^\s*\*\*\* COPIA.*\n/, "");
  if (t.tipo === "comanda" && t.comanda_id && !/:v\d+:/.test(t.clave)) {
    const c = await q1<{ contenido: ContenidoComanda; emitida_en: Date }>("select contenido, emitida_en from comandas where id=$1", [t.comanda_id], tx);
    contenido = textoComanda(c!.contenido, c!.emitida_en, 42, copia);
  } else contenido = `${" ".repeat(10)}*** COPIA ${copia} ***\n${contenido}`;
  const r = await q1<{ id: string }>(
    `insert into trabajos_impresion(impresora_id, tipo, pedido_id, comanda_id, es_copia, copia_numero, clave, contenido, autorizado_por, motivo_copia) values ($1,$2,$3,$4,true,$5,$6,$7,$8,$9) returning id`,
    [t.impresora_id, t.tipo, t.pedido_id, t.comanda_id, copia, base.replace(/:original$/, `:copia:${copia}`), contenido, actor.usuarioId, motivo.trim().slice(0, 200)], tx);
  await auditar(tx, actor, "impresion.reimprimir", "trabajo_impresion", r!.id, { original: t.id, copia, motivo });
  if (t.pedido_id) await q("insert into pedido_eventos(pedido_id, tipo, usuario_id, actor, detalle) values ($1,'reimpresion',$2,$3,$4)", [t.pedido_id, actor.usuarioId, `${actor.tipo}:${actor.nombre}`, `Copia ${copia} (${t.tipo}): ${motivo.trim()}`], tx);
  return { id: r!.id, copia };
}

/**
 * Procesa la cola con el adaptador SIMULADO: escribe el contenido en la base como "impreso" o registra el fallo
 * según el estado simulado de la impresora. Un trabajo con error se reintenta (máx. 5); uno "incierto" no.
 */
export async function procesarCola(tx: Tx, impresoraId?: string) {
  const trabajos = await q<{ id: string; impresora_id: string; intentos: number; pedido_id: string | null; tipo: string }>(
    `select t.id, t.impresora_id, t.intentos, t.pedido_id, t.tipo from trabajos_impresion t
     where t.estado in ('pendiente','error') and t.intentos < 5 and ($1::text is null or t.impresora_id = $1)
     order by t.creado_en for update skip locked limit 20`, [impresoraId ?? null], tx);
  const resultado = { impresos: 0, errores: 0, inciertos: 0 };
  for (const t of trabajos) {
    const imp = await q1<{ estado_simulado: string; adaptador: string }>("select estado_simulado, adaptador from impresoras where id=$1", [t.impresora_id], tx);
    if (imp?.adaptador !== "simulado") continue; // el agente local real confirma por su propio canal
    if (imp.estado_simulado === "lista") {
      await q("update trabajos_impresion set estado='impreso', intentos=intentos+1, impreso_en=now(), actualizado_en=now(), ultimo_error=null where id=$1", [t.id], tx);
      resultado.impresos++;
    } else if (imp.estado_simulado === "acuse_perdido") {
      await q("update trabajos_impresion set estado='incierto', intentos=intentos+1, actualizado_en=now(), ultimo_error='Sin acuse del agente: pudo haberse impreso. Verifica en la impresora.' where id=$1", [t.id], tx);
      resultado.inciertos++;
    } else {
      const msg = imp.estado_simulado === "sin_papel" ? "Impresora sin papel" : "Impresora desconectada";
      await q("update trabajos_impresion set estado='error', intentos=intentos+1, actualizado_en=now(), ultimo_error=$2 where id=$1", [t.id, msg], tx);
      resultado.errores++;
    }
    if (t.pedido_id) await q("select pg_notify('ahp_pedidos', $1)", [t.pedido_id], tx);
  }
  return resultado;
}

/** El operador resuelve un trabajo incierto o con error: confirmar impreso, reintentar o descartar. */
export async function resolverTrabajo(tx: Tx, actor: Actor, trabajoId: string, accion: "confirmar_impreso" | "reintentar" | "cancelar") {
  exigir(actor, "impresion.reimprimir");
  const t = await q1<{ estado: string; pedido_id: string | null }>("select estado, pedido_id from trabajos_impresion where id=$1 for update", [trabajoId], tx);
  if (!t) throw falla("NO_ENCONTRADO", "Trabajo no encontrado.");
  if (!["error", "incierto"].includes(t.estado)) throw falla("ESTADO", "Solo se resuelven trabajos con error o inciertos.");
  const nuevo = accion === "confirmar_impreso" ? "impreso" : accion === "reintentar" ? "pendiente" : "cancelado";
  await q("update trabajos_impresion set estado=$2, intentos = case when $2='pendiente' then 0 else intentos end, actualizado_en=now(), impreso_en = case when $2='impreso' then now() else impreso_en end where id=$1", [trabajoId, nuevo], tx);
  await auditar(tx, actor, `impresion.${accion}`, "trabajo_impresion", trabajoId, { de: t.estado });
  if (t.pedido_id) await q("select pg_notify('ahp_pedidos', $1)", [t.pedido_id], tx);
}

export async function fijarEstadoSimulado(tx: Tx, actor: Actor, impresoraId: string, estado: string) {
  exigir(actor, "impresion.configurar");
  if (!["lista", "sin_papel", "desconectada", "acuse_perdido"].includes(estado)) throw falla("VALIDACION", "Estado no válido.");
  await q("update impresoras set estado_simulado=$2, actualizado_en=now() where id=$1", [impresoraId, estado], tx);
  await auditar(tx, actor, "impresion.simular_estado", "impresora", impresoraId, { estado });
}
