// Clientes, consentimientos, segmentos por frecuencia, cupones y campañas. Las campañas quedan en BORRADOR:
// ningún mensaje se envía sin autorización expresa y solo a clientes con consentimiento.
import { q, q1, type Tx } from "./db";
import { falla } from "./errores";
import { auditar } from "./auditoria";
import { exigir } from "./guardias";
import { puede, type Actor } from "./seguridad/permisos";
import { isCedula, isRuc } from "@/lib/sri/tax-id.js";

export type DatosCliente = {
  id?: string; nombre: string; telefono?: string | null; email?: string | null; tipo_identificacion?: string | null; identificacion?: string | null; direccion?: string;
  consentimiento_marketing?: boolean; notas?: string; tipo_persona?: "natural" | "juridica"; nombre_comercial?: string; ruc_adicional?: string | null;
  es_extranjero?: boolean; es_proveedor?: boolean; es_empleado?: boolean; activo?: boolean;
};

/** Valida la identificación como lo hace la factura (cédula y RUC con dígito verificador; pasaporte alfanumérico). */
export function validarIdentificacion(tipo: string | null | undefined, numero: string | null | undefined) {
  const id = String(numero ?? "").replace(/[\s.-]/g, "").toUpperCase();
  if (!tipo && !id) return { tipo: null, id: null };
  if (!["cedula", "ruc", "pasaporte"].includes(String(tipo))) throw falla("VALIDACION", "Tipo de identificación: cédula, RUC o pasaporte.");
  if (tipo === "cedula" && !isCedula(id)) throw falla("VALIDACION", "Cédula no válida (10 dígitos con dígito verificador).");
  if (tipo === "ruc" && !isRuc(id)) throw falla("VALIDACION", "RUC no válido (13 dígitos con dígito verificador).");
  if (tipo === "pasaporte" && !/^[A-Z0-9]{5,20}$/.test(id)) throw falla("VALIDACION", "Pasaporte: 5 a 20 letras o números.");
  return { tipo: tipo as string, id };
}

/**
 * Crea o edita una persona (cliente). Al editar, un campo que no viene (undefined) conserva su valor: así una pantalla
 * o integración que no conoce un campo nunca lo borra. Una identificación corregida y válida quita la marca «por revisar».
 */
export async function guardarCliente(tx: Tx, actor: Actor, d: DatosCliente) {
  exigir(actor, "clientes.gestionar");
  const nombre = d.nombre?.trim() ?? "";
  if (nombre.length < 2) throw falla("VALIDACION", "Nombre o razón social requerido.");
  const tel = d.telefono == null ? d.telefono : String(d.telefono).replace(/[\s()-]/g, "");
  if (tel && !/^\+?\d{8,15}$/.test(tel)) throw falla("VALIDACION", "Teléfono: 8 a 15 dígitos, con prefijo internacional opcional.");
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) throw falla("VALIDACION", "Correo no válido.");
  const ident = d.tipo_identificacion === undefined && d.identificacion === undefined ? undefined : validarIdentificacion(d.tipo_identificacion, d.identificacion);
  const rucAd = d.ruc_adicional === undefined ? undefined : d.ruc_adicional == null || d.ruc_adicional === "" ? null : String(d.ruc_adicional).replace(/\D/g, "");
  if (rucAd && !isRuc(rucAd)) throw falla("VALIDACION", "RUC adicional no válido.");
  if (d.tipo_persona && !["natural", "juridica"].includes(d.tipo_persona)) throw falla("VALIDACION", "Tipo de persona: natural o jurídica.");
  if (d.tipo_persona === "juridica" && ident && ident.tipo !== "ruc") throw falla("VALIDACION", "Una persona jurídica se identifica con su RUC.");
  if (ident?.id) {
    const otro = await q1<{ nombre: string }>("select nombre from clientes where tipo_identificacion=$1 and identificacion=$2 and id is distinct from $3", [ident.tipo, ident.id, d.id ?? null], tx);
    if (otro) throw falla("CONFLICTO", `Esa identificación ya pertenece a «${otro.nombre}».`);
  }
  if (tel) {
    const otro = await q1<{ nombre: string }>("select nombre from clientes where telefono=$1 and id is distinct from $2", [tel, d.id ?? null], tx);
    if (otro) throw falla("CONFLICTO", `Ese teléfono ya pertenece a «${otro.nombre}».`);
  }
  const cambia = (v: unknown) => v !== undefined;
  const campos: [string, unknown, boolean][] = [
    ["nombre", nombre.slice(0, 120), true], ["telefono", tel || null, cambia(d.telefono)], ["email", d.email ? d.email.toLowerCase() : null, cambia(d.email)],
    ["tipo_identificacion", ident?.tipo ?? null, ident !== undefined], ["identificacion", ident?.id ?? null, ident !== undefined],
    ["direccion", (d.direccion ?? "").trim().slice(0, 300), cambia(d.direccion)], ["notas", (d.notas ?? "").slice(0, 1000), cambia(d.notas)],
    ["tipo_persona", d.tipo_persona ?? null, cambia(d.tipo_persona)], ["nombre_comercial", (d.nombre_comercial ?? "").trim().slice(0, 120), cambia(d.nombre_comercial)],
    ["ruc_adicional", rucAd ?? null, rucAd !== undefined], ["es_extranjero", d.es_extranjero ?? null, cambia(d.es_extranjero)],
    ["es_proveedor", d.es_proveedor ?? null, cambia(d.es_proveedor)], ["es_empleado", d.es_empleado ?? null, cambia(d.es_empleado)], ["activo", d.activo ?? null, cambia(d.activo)],
  ];
  let id: string;
  if (d.id) {
    const usados = campos.filter(([, , si]) => si);
    const sets = usados.map(([col], i) => `${col}=$${i + 2}`);
    if (ident !== undefined) sets.push("identificacion_por_revisar=false");
    const n = usados.length + 2;
    if (cambia(d.consentimiento_marketing)) sets.push(`consentimiento_en = case when $${n} and not consentimiento_marketing then now() when not $${n} then null else consentimiento_en end`, `consentimiento_marketing=$${n}`);
    const params = [d.id, ...usados.map(([, v]) => v), ...(cambia(d.consentimiento_marketing) ? [Boolean(d.consentimiento_marketing)] : [])];
    const r = await q1<{ id: string }>(`update clientes set ${sets.join(", ")} where id=$1 returning id`, params, tx);
    if (!r) throw falla("NO_ENCONTRADO", "Cliente no encontrado.");
    id = r.id;
  } else {
    const ins = campos.filter(([, v]) => v !== null && v !== undefined);
    const k = ins.length + 1;
    const r = await q1<{ id: string }>(`insert into clientes(${[...ins.map(([col]) => col), "consentimiento_marketing", "consentimiento_en"].join(", ")})
      values (${ins.map((_, i) => `$${i + 1}`).join(", ")}${ins.length ? ", " : ""}$${k}, case when $${k} then now() end) returning id`, [...ins.map(([, v]) => v), Boolean(d.consentimiento_marketing)], tx);
    id = r!.id;
  }
  await auditar(tx, actor, d.id ? "crm.cliente_editar" : "crm.cliente", "cliente", id, { campos: campos.filter(([, , si]) => si || !d.id).map(([col]) => col), consentimiento: d.consentimiento_marketing });
  return id;
}

export type ClienteBuscado = { id: string; nombre: string; telefono: string | null; email: string | null; tipo_identificacion: string | null; identificacion: string | null; direccion: string };

/** Buscador de clientes para Vender y para la factura: por teléfono o identificación (dígitos) o por nombre o correo. */
export async function buscarClientes(texto: string, tx?: Tx): Promise<ClienteBuscado[]> {
  const t = texto.trim().slice(0, 60);
  if (t.length < 2) return [];
  const digitos = t.replace(/[\s+-]/g, "");
  const esNumero = /^\d{2,20}$/.test(digitos);
  const patron = `%${t.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const campos = "select id, nombre, telefono, email, tipo_identificacion, identificacion, direccion from clientes";
  return esNumero
    ? q<ClienteBuscado>(`${campos} where regexp_replace(coalesce(telefono,''), '\\D', '', 'g') like $1 or identificacion like $1
        order by (identificacion = $2) desc nulls last, nombre limit 8`, [`%${digitos}%`, digitos], tx)
    : q<ClienteBuscado>(`${campos} where nombre ilike $1 or email ilike $1 order by nombre limit 8`, [patron], tx);
}

/**
 * Al emitir una factura con identificación: crea o completa el cliente (por tipo + número de identificación) y enlaza el
 * pedido si aún no tenía cliente. No borra datos existentes (teléfono, notas, consentimiento): solo completa nombre,
 * correo y dirección. Si el usuario no gestiona clientes, no hace nada y la factura sigue su curso.
 */
export async function registrarComprador(tx: Tx, actor: Actor, pedidoId: string, c: { tipo?: string; identificacion?: string; razon_social?: string; direccion?: string; email?: string }) {
  if (!c || c.tipo === "consumidor_final" || !["cedula", "ruc", "pasaporte"].includes(String(c.tipo)) || !puede(actor, "clientes.gestionar")) return null;
  const ident = String(c.identificacion ?? "").trim().slice(0, 20), nombre = String(c.razon_social ?? "").trim().slice(0, 120);
  if (!ident || nombre.length < 2) return null;
  const email = c.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email) ? c.email.toLowerCase() : null;
  const direccion = String(c.direccion ?? "").trim().slice(0, 300);
  const ex = await q1<{ id: string }>("select id from clientes where tipo_identificacion=$1 and identificacion=$2 order by creado_en limit 1", [c.tipo, ident], tx);
  const id = ex
    ? (await q1<{ id: string }>(`update clientes set nombre=$2, email=coalesce($3, email), direccion=case when $4 <> '' then $4 else direccion end where id=$1 returning id`, [ex.id, nombre, email, direccion], tx))!.id
    : (await q1<{ id: string }>("insert into clientes(nombre, email, tipo_identificacion, identificacion, direccion, origen) values ($1,$2,$3,$4,$5,'factura') returning id", [nombre, email, c.tipo, ident, direccion], tx))!.id;
  await q("update pedidos set cliente_id=$2 where id=$1 and cliente_id is null", [pedidoId, id], tx);
  await auditar(tx, actor, ex ? "crm.cliente_desde_factura" : "crm.cliente_creado_desde_factura", "cliente", id, { pedido_id: pedidoId });
  return id;
}

export const SEGMENTOS = {
  frecuentes: "4 o más pedidos en 60 días",
  nuevos: "Primer pedido en los últimos 30 días",
  inactivos: "Sin pedidos en 45 días",
  todos_con_consentimiento: "Todos los que aceptaron recibir promociones",
} as const;

/** Lista de personas con su consumo. Con texto, filtra por nombre, nombre comercial, identificación, teléfono o correo. */
export async function clientesConMetricas(tx?: Tx, texto = "") {
  const t = texto.trim().slice(0, 60), digitos = t.replace(/[\s+-]/g, ""), numero = /^\d{2,20}$/.test(digitos);
  const filtro = !t ? "" : numero
    ? "where regexp_replace(coalesce(c.telefono,''), '\\D', '', 'g') like $1 or c.identificacion like $1 or c.ruc_adicional like $1"
    : "where c.nombre ilike $1 or c.nombre_comercial ilike $1 or c.email ilike $1";
  const param = !t ? [] : numero ? [`%${digitos}%`] : [`%${t.replace(/[\\%_]/g, (m) => "\\" + m)}%`];
  return q(`select c.id, c.nombre, c.nombre_comercial, c.telefono, c.email, c.direccion, c.notas, c.tipo_identificacion, c.identificacion, c.ruc_adicional, c.tipo_persona,
      c.es_extranjero, c.es_proveedor, c.es_empleado, c.activo, c.identificacion_por_revisar, c.origen, c.consentimiento_marketing, c.creado_en,
      count(p.id) filter (where p.estado <> 'cancelado') pedidos, coalesce(sum(p.total_centavos) filter (where p.estado <> 'cancelado'),0) total_centavos,
      max(p.creado_en) ultimo_pedido, min(p.creado_en) primer_pedido,
      count(p.id) filter (where p.estado <> 'cancelado' and p.creado_en > now() - interval '60 days') pedidos_60d
    from clientes c left join pedidos p on p.cliente_id = c.id ${filtro} group by c.id order by total_centavos desc, c.nombre limit 300`, param, tx);
}

/** Historial de una persona: últimos pedidos y facturas. */
export async function historialCliente(id: string, tx?: Tx) {
  const [pedidos, comprobantes] = await Promise.all([
    q("select id, numero, canal, modalidad, estado, estado_pago, total_centavos, creado_en from pedidos where cliente_id=$1 order by creado_en desc limit 20", [id], tx),
    q(`select c.id, c.estab, c.pto_emi, c.secuencial, c.estado, c.importe_total_centavos, c.creado_en, p.numero pedido from comprobantes c join pedidos p on p.id=c.pedido_id
        where p.cliente_id=$1 and c.cod_doc='01' order by c.creado_en desc limit 20`, [id], tx),
  ]);
  return { pedidos, comprobantes };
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
