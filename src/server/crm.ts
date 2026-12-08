// Clientes, consentimientos, segmentos por frecuencia, cupones y campañas. Las campañas quedan en BORRADOR:
// ningún mensaje se envía sin autorización expresa y solo a clientes con consentimiento.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import type { Actor } from "./seguridad/permisos";

export async function guardarCliente(tx: Tx, actor: Actor, d: { id?: string; nombre: string; telefono?: string; email?: string; tipo_identificacion?: string | null; identificacion?: string; direccion?: string; consentimiento_marketing?: boolean; notas?: string }) {
  exigir(actor, "clientes.gestionar");
  if (!d.nombre || d.nombre.trim().length < 2) throw falla("VALIDACION", "Nombre requerido.");
  if (d.telefono && !/^\+?\d{8,15}$/.test(d.telefono)) throw falla("VALIDACION", "Teléfono: 8 a 15 dígitos, con prefijo internacional opcional.");
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw falla("VALIDACION", "Correo no válido.");
  const vals = [d.nombre.trim().slice(0, 120), d.telefono || null, d.email?.toLowerCase() || null, d.tipo_identificacion || null, d.identificacion?.slice(0, 20) || null, (d.direccion ?? "").slice(0, 300), Boolean(d.consentimiento_marketing), (d.notas ?? "").slice(0, 500)];
  const r = d.id
    ? await q1<{ id: string }>(`update clientes set nombre=$2, telefono=$3, email=$4, tipo_identificacion=$5, identificacion=$6, direccion=$7,
        consentimiento_en = case when $8 and not consentimiento_marketing then now() when not $8 then null else consentimiento_en end, consentimiento_marketing=$8, notas=$9 where id=$1 returning id`, [d.id, ...vals], tx)
    : await q1<{ id: string }>(`insert into clientes(nombre, telefono, email, tipo_identificacion, identificacion, direccion, consentimiento_marketing, notas, consentimiento_en)
        values ($1,$2,$3,$4,$5,$6,$7,$8, case when $7 then now() end) returning id`, vals, tx);
  await auditar(tx, actor, "crm.cliente", "cliente", r!.id, { consentimiento: Boolean(d.consentimiento_marketing) });
  return r!.id;
}

export const SEGMENTOS = {
  frecuentes: "4 o más pedidos en 60 días",
  nuevos: "Primer pedido en los últimos 30 días",
  inactivos: "Sin pedidos en 45 días",
  todos_con_consentimiento: "Todos los que aceptaron recibir promociones",
} as const;

export async function clientesConMetricas(tx?: Tx) {
  return q(`select c.id, c.nombre, c.telefono, c.email, c.consentimiento_marketing, c.creado_en,
      count(p.id) filter (where p.estado <> 'cancelado') pedidos, coalesce(sum(p.total_centavos) filter (where p.estado <> 'cancelado'),0) total_centavos,
      max(p.creado_en) ultimo_pedido, min(p.creado_en) primer_pedido,
      count(p.id) filter (where p.estado <> 'cancelado' and p.creado_en > now() - interval '60 days') pedidos_60d
    from clientes c left join pedidos p on p.cliente_id = c.id group by c.id order by total_centavos desc, c.nombre limit 500`, [], tx);
}

export async function contarSegmento(segmento: keyof typeof SEGMENTOS, tx?: Tx) {
  const filas = await clientesConMetricas(tx) as { consentimiento_marketing: boolean; pedidos: string; pedidos_60d: string; ultimo_pedido: Date | null; primer_pedido: Date | null }[];
  const ahora = Date.now(), d = (x: Date | null) => (x ? (ahora - new Date(x).getTime()) / 86_400_000 : Infinity);
  return filas.filter((c) => c.consentimiento_marketing && (
    segmento === "frecuentes" ? Number(c.pedidos_60d) >= 4 : segmento === "nuevos" ? d(c.primer_pedido) <= 30 : segmento === "inactivos" ? Number(c.pedidos) > 0 && d(c.ultimo_pedido) > 45 : true)).length;
}

export async function crearCampana(tx: Tx, actor: Actor, d: { nombre: string; segmento: keyof typeof SEGMENTOS; mensaje: string }) {
  exigir(actor, "marketing.gestionar");
  if (!SEGMENTOS[d.segmento]) throw falla("VALIDACION", "Segmento no válido.");
  if (!d.nombre?.trim() || !d.mensaje?.trim() || d.mensaje.length > 1000) throw falla("VALIDACION", "Nombre y mensaje (máx. 1000) requeridos.");
  const n = await contarSegmento(d.segmento, tx);
  const r = await q1<{ id: string }>("insert into campanas(nombre, segmento, mensaje, destinatarios, creado_por) values ($1,$2,$3,$4,$5) returning id", [d.nombre.trim().slice(0, 120), d.segmento, d.mensaje.trim(), n, actor.usuarioId], tx);
  await auditar(tx, actor, "crm.campana_borrador", "campana", r!.id, { segmento: d.segmento, destinatarios: n });
  return { id: r!.id, destinatarios: n };
}

export async function guardarPromocion(tx: Tx, actor: Actor, d: { codigo: string; descripcion: string; tipo: "porcentaje" | "monto"; valor: number; minimo_centavos?: number; inicia_en: string; termina_en: string; usos_maximos?: number | null }) {
  exigir(actor, "marketing.gestionar");
  const codigo = d.codigo?.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(codigo ?? "")) throw falla("VALIDACION", "Código de 3 a 20 letras o números.");
  if (!(Number.isInteger(d.valor) && d.valor > 0) || (d.tipo === "porcentaje" && d.valor > 100)) throw falla("VALIDACION", "Valor no válido.");
  const r = await q1<{ id: string }>(`insert into promociones(codigo, descripcion, tipo, valor, minimo_centavos, inicia_en, termina_en, usos_maximos) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [codigo, d.descripcion.trim().slice(0, 200), d.tipo, d.valor, d.minimo_centavos ?? 0, d.inicia_en, d.termina_en, d.usos_maximos ?? null], tx);
  await auditar(tx, actor, "crm.promocion", "promocion", r!.id, { codigo });
  return r!.id;
}
