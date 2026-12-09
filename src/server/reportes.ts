// AHP-004 §6-§7: centro de reportes. Todo sale de la base de datos (en la demostración: la base de pruebas con datos
// ficticios); ningún indicador se rellena ni se estima en silencio. Cada reporte declara qué filtros aplica: un filtro
// que no tiene sentido para un reporte se informa como «no aplica», nunca se ignora sin decirlo.
// Importes en centavos en los datos; la exportación los convierte a dólares (números, no texto).
import { q, q1 } from "./db";
import { falla } from "./errores";
import { enRango, resumenFinanciero, rentabilidadPorCanal, rentabilidadPorProducto, validarRango, type Rango } from "./finanzas";
import { catalogoConDisponibilidad } from "./menu";
import { IVA_RATES } from "@/lib/sri/codes.js";

export type Filtros = Rango & { canal?: string | null; modalidad?: string | null; producto_id?: string | null; categoria_id?: string | null; usuario_id?: string | null; metodo?: string | null; agrupar?: "dia" | "semana" | "mes" };
type Tipo = "texto" | "usd" | "numero" | "pct" | "cantidad" | "fecha" | "minutos";
export type Columna = { clave: string; titulo: string; tipo: Tipo };
export type Reporte = { id: string; titulo: string; columnas: Columna[]; filas: Record<string, unknown>[]; notas: string[]; estado: "completo" | "incompleto" | "estimado"; filtros_aplicados: string[]; filtros_no_aplican: string[] };
type FiltroClave = "canal" | "modalidad" | "producto_id" | "categoria_id" | "usuario_id" | "metodo" | "agrupar";

export const CATALOGO: { id: string; grupo: string; titulo: string; descripcion: string; filtros: FiltroClave[] }[] = [
  { id: "ventas_periodo", grupo: "Ventas", titulo: "Ventas por día, semana o mes", descripcion: "Pedidos entregados, ticket promedio, descuentos y devoluciones por período.", filtros: ["agrupar", "canal", "modalidad", "producto_id", "categoria_id", "usuario_id", "metodo"] },
  { id: "ventas_producto", grupo: "Ventas", titulo: "Ventas por producto", descripcion: "Unidades e importe por producto y tamaño en pedidos entregados.", filtros: ["canal", "modalidad", "producto_id", "categoria_id", "usuario_id"] },
  { id: "ventas_canal", grupo: "Ventas", titulo: "Ventas por canal y modalidad", descripcion: "Pedidos, importe y ticket promedio por canal y modalidad.", filtros: ["canal", "modalidad", "usuario_id", "metodo"] },
  { id: "rentabilidad_producto", grupo: "Rentabilidad", titulo: "Rentabilidad por producto", descripcion: "Base neta de IVA, costo real o estimado y margen por producto.", filtros: [] },
  { id: "rentabilidad_canal", grupo: "Rentabilidad", titulo: "Rentabilidad por canal", descripcion: "Base neta, costo y comisión (real, estimada o faltante) por canal.", filtros: [] },
  { id: "costo_recetas", grupo: "Rentabilidad", titulo: "Costo de recetas", descripcion: "Costo actual de cada producto y tamaño según la receta aprobada y el costo promedio de los insumos.", filtros: ["producto_id"] },
  { id: "estado_resultados", grupo: "Finanzas", titulo: "Inteligencia financiera", descripcion: "Ingresos, costo de ventas, márgenes, comisiones, gastos y resultado operativo estimado.", filtros: [] },
  { id: "consumo_insumos", grupo: "Inventario", titulo: "Consumo de insumos", descripcion: "Insumos consumidos por las ventas (neto de recuperaciones) y su costo.", filtros: [] },
  { id: "inventario", grupo: "Inventario", titulo: "Inventario valorizado", descripcion: "Existencia, reservado, libre, mínimo y valor al costo promedio.", filtros: [] },
  { id: "kardex", grupo: "Inventario", titulo: "Kardex del período", descripcion: "Entradas y salidas por insumo y tipo de movimiento.", filtros: ["usuario_id"] },
  { id: "mermas", grupo: "Inventario", titulo: "Mermas", descripcion: "Mermas por origen e insumo, con su costo.", filtros: ["usuario_id"] },
  { id: "compras", grupo: "Compras", titulo: "Compras por proveedor", descripcion: "Órdenes, recepciones e importe por proveedor.", filtros: ["usuario_id"] },
  { id: "cuentas_pagar", grupo: "Compras", titulo: "Cuentas por pagar", descripcion: "Compras recibidas y lo pagado registrado como gasto de esa compra.", filtros: [] },
  { id: "arqueos", grupo: "Caja", titulo: "Arqueos y diferencias de caja", descripcion: "Turnos con efectivo esperado, contado, diferencia y lote de tarjeta.", filtros: ["usuario_id"] },
  { id: "cobros_metodo", grupo: "Caja", titulo: "Cobros por forma de pago", descripcion: "Cobros confirmados y reembolsos por forma de pago y usuario.", filtros: ["metodo", "usuario_id"] },
  { id: "comisiones", grupo: "Plataformas", titulo: "Comisiones de plataformas", descripcion: "Liquidaciones registradas y comisiones reales o estimadas.", filtros: ["canal"] },
  { id: "devoluciones", grupo: "Control", titulo: "Devoluciones, anulaciones y cancelaciones", descripcion: "Devoluciones, reversos de pago y pedidos cancelados con su motivo.", filtros: ["canal", "usuario_id"] },
  { id: "tiempos", grupo: "Operación", titulo: "Tiempos de preparación y entrega", descripcion: "Minutos de cocina y de entrega por canal y modalidad, y pedidos demorados.", filtros: ["canal", "modalidad"] },
];

const ETQ_FILTRO: Record<FiltroClave, string> = { canal: "canal", modalidad: "modalidad", producto_id: "producto", categoria_id: "categoría", usuario_id: "usuario", metodo: "forma de pago", agrupar: "agrupación" };
const CANALES = ["mostrador", "whatsapp", "pedidosya", "ubereats"], MODALIDADES = ["para_llevar", "servir", "retirar", "domicilio"], METODOS = ["efectivo", "tarjeta", "transferencia"];
const UUID = /^[0-9a-f-]{36}$/i;

export function validarFiltros(f: Partial<Filtros>): Filtros {
  const r = validarRango(f);
  const ok = (v: unknown, lista: string[]) => (typeof v === "string" && lista.includes(v) ? v : null);
  const id = (v: unknown) => { if (v == null || v === "") return null; if (typeof v !== "string" || !UUID.test(v)) throw falla("VALIDACION", "Filtro no válido."); return v; };
  return { ...r, canal: ok(f.canal, CANALES), modalidad: ok(f.modalidad, MODALIDADES), metodo: ok(f.metodo, METODOS), producto_id: id(f.producto_id), categoria_id: id(f.categoria_id), usuario_id: id(f.usuario_id),
    agrupar: f.agrupar === "semana" || f.agrupar === "mes" ? f.agrupar : "dia" };
}

/** Condiciones SQL sobre «p» (pedidos) para los filtros que aplican. Devuelve el texto y los parámetros desde $3. */
function filtroPedidos(f: Filtros, aplica: FiltroClave[]) {
  const w: string[] = [], v: unknown[] = [];
  const par = (x: unknown) => { v.push(x); return `$${v.length + 2}`; };
  if (aplica.includes("canal") && f.canal) w.push(`p.canal = ${par(f.canal)}`);
  if (aplica.includes("modalidad") && f.modalidad) w.push(`p.modalidad = ${par(f.modalidad)}`);
  if (aplica.includes("usuario_id") && f.usuario_id) w.push(`p.creado_por = ${par(f.usuario_id)}`);
  if (aplica.includes("metodo") && f.metodo) w.push(`exists (select 1 from pagos pg where pg.pedido_id = p.id and pg.estado = 'confirmado' and pg.metodo = ${par(f.metodo)})`);
  if (aplica.includes("producto_id") && f.producto_id) w.push(`exists (select 1 from pedido_items i where i.pedido_id = p.id and i.producto_id = ${par(f.producto_id)})`);
  if (aplica.includes("categoria_id") && f.categoria_id) w.push(`exists (select 1 from pedido_items i join productos pr on pr.id = i.producto_id where i.pedido_id = p.id and pr.categoria_id = ${par(f.categoria_id)})`);
  return { sql: w.length ? ` and ${w.join(" and ")}` : "", params: v };
}

export async function generarReporte(id: string, entrada: Partial<Filtros>): Promise<Reporte> {
  const def = CATALOGO.find((c) => c.id === id);
  if (!def) throw falla("NO_ENCONTRADO", "Reporte no encontrado.");
  const f = validarFiltros(entrada);
  const pedidos = (claves: FiltroClave[] = def.filtros) => filtroPedidos(f, claves);
  const dados = (Object.keys(ETQ_FILTRO) as FiltroClave[]).filter((k) => k !== "agrupar" && f[k]);
  const base = { id, titulo: def.titulo, notas: [] as string[], estado: "completo" as Reporte["estado"],
    filtros_aplicados: dados.filter((k) => def.filtros.includes(k)).map((k) => ETQ_FILTRO[k]), filtros_no_aplican: dados.filter((k) => !def.filtros.includes(k)).map((k) => ETQ_FILTRO[k]) };
  const R = [f.desde, f.hasta];
  const n = (x: unknown) => (x == null ? null : Number(x));

  switch (id) {
    case "ventas_periodo": {
      const w = pedidos();
      const trunc = f.agrupar === "mes" ? "month" : f.agrupar === "semana" ? "week" : "day";
      const filas = await q(`select to_char(date_trunc('${trunc}', p.finalizado_en at time zone 'America/Guayaquil'), 'YYYY-MM-DD') periodo,
          count(*)::int pedidos, sum(p.subtotal_centavos)::bigint precio_lista, sum(p.descuento_centavos)::bigint descuentos, sum(p.envio_centavos)::bigint envio, sum(p.total_centavos)::bigint total,
          round(avg(p.total_centavos))::bigint ticket,
          coalesce(sum((select sum(d.valor_centavos) from devoluciones d where d.pedido_id = p.id)), 0)::bigint devoluciones
        from pedidos p where p.estado = 'finalizado' and ${enRango("p.finalizado_en")}${w.sql} group by 1 order by 1`, [...R, ...w.params]);
      return { ...base, columnas: [col("periodo", f.agrupar === "mes" ? "Mes" : f.agrupar === "semana" ? "Semana (lunes)" : "Día", "fecha"), col("pedidos", "Pedidos", "numero"), col("precio_lista", "Precio de lista", "usd"),
        col("descuentos", "Descuentos", "usd"), col("envio", "Envío", "usd"), col("total", "Total con IVA", "usd"), col("ticket", "Ticket promedio", "usd"), col("devoluciones", "Devuelto (de estos pedidos)", "usd")],
        filas: conTotales(filas, ["pedidos", "precio_lista", "descuentos", "envio", "total", "devoluciones"], "periodo"),
        notas: ["Venta = pedido entregado (finalizado), por fecha de entrega. Incluye IVA. En pedidos de plataforma el total es el precio al cliente; el ingreso del local y la comisión están en Rentabilidad por canal."] };
    }
    case "ventas_producto": {
      const w = pedidos(["canal", "modalidad", "usuario_id"]);
      const extra: string[] = [], params = [...R, ...w.params];
      if (f.producto_id) { params.push(f.producto_id); extra.push(`i.producto_id = $${params.length}`); }
      if (f.categoria_id) { params.push(f.categoria_id); extra.push(`pr.categoria_id = $${params.length}`); }
      const filas = await q(`select pr.nombre producto, coalesce(t.nombre, 'Único') tamano, c.nombre categoria, sum(i.cantidad)::int unidades, sum(i.total_centavos)::bigint importe,
          coalesce(sum((select sum(di.cantidad) from devolucion_items di where di.pedido_item_id = i.id)), 0)::int devueltas
        from pedido_items i join pedidos p on p.id = i.pedido_id join productos pr on pr.id = i.producto_id join categorias c on c.id = pr.categoria_id left join tamanos t on t.id = i.tamano_id
        where p.estado = 'finalizado' and ${enRango("p.finalizado_en")}${w.sql}${extra.length ? ` and ${extra.join(" and ")}` : ""}
        group by pr.nombre, t.nombre, c.nombre, t.orden order by importe desc`, params);
      return { ...base, columnas: [col("producto", "Producto"), col("tamano", "Tamaño"), col("categoria", "Categoría"), col("unidades", "Unidades", "numero"), col("devueltas", "Devueltas", "numero"), col("importe", "Importe de línea con IVA", "usd")],
        filas: conTotales(filas, ["unidades", "devueltas", "importe"], "producto"), notas: ["Importe de línea antes del descuento del pedido. Para el margen por producto usa Rentabilidad por producto."] };
    }
    case "ventas_canal": {
      const w = pedidos();
      const filas = await q(`select p.canal, p.modalidad, count(*)::int pedidos, sum(p.total_centavos)::bigint total, round(avg(p.total_centavos))::bigint ticket
        from pedidos p where p.estado = 'finalizado' and ${enRango("p.finalizado_en")}${w.sql} group by 1, 2 order by total desc`, [...R, ...w.params]);
      return { ...base, columnas: [col("canal", "Canal"), col("modalidad", "Modalidad"), col("pedidos", "Pedidos", "numero"), col("total", "Total con IVA", "usd"), col("ticket", "Ticket promedio", "usd")], filas: conTotales(filas, ["pedidos", "total"], "canal") };
    }
    case "rentabilidad_producto": {
      const r = await rentabilidadPorProducto(f);
      const falta = r.some((x) => x.costo_pendiente);
      return { ...base, estado: falta ? "incompleto" : r.some((x) => x.costo_fuente === "estimado") ? "estimado" : "completo",
        columnas: [col("producto", "Producto"), col("tamano", "Tamaño"), col("unidades", "Unidades", "numero"), col("ventas_netas_centavos", "Base neta (sin IVA)", "usd"), col("costo_centavos", "Costo", "usd"), col("costo_fuente", "Fuente del costo"), col("margen_centavos", "Margen", "usd"), col("margen_pct", "Margen %", "pct")],
        filas: r.map((x) => ({ ...x, tamano: x.tamano ?? "Único" })), notas: ["Costo real = consumo del kardex (lotes FEFO); estimado = fórmula congelada al vender. «falta» = sin costo: el margen no se calcula."] };
    }
    case "rentabilidad_canal": {
      const r = await rentabilidadPorCanal(f);
      return { ...base, estado: r.some((x) => x.margen_centavos == null && x.pedidos) ? "incompleto" : r.some((x) => ["estimada", "mixta"].includes(x.comision_fuente)) ? "estimado" : "completo",
        columnas: [col("canal", "Canal"), col("pedidos", "Pedidos", "numero"), col("ventas_netas_centavos", "Base neta", "usd"), col("aporte_plataforma_centavos", "Aporte de plataforma", "usd"), col("costo_centavos", "Costo", "usd"), col("comision_centavos", "Comisión", "usd"), col("comision_fuente", "Fuente de la comisión"), col("margen_centavos", "Margen de contribución", "usd")],
        filas: r, notas: ["Comisión real = liquidación registrada; estimada = % del contrato cargado; «falta» = sin contrato ni liquidación: el margen no se calcula."] };
    }
    case "costo_recetas": {
      const cat = await catalogoConDisponibilidad();
      const filas = cat.productos.filter((p) => !f.producto_id || p.id === f.producto_id).flatMap((p) => p.variantes.map((v) => {
        const tasa = (IVA_RATES as Record<string, { rate: number }>)[p.iva_codigo]?.rate ?? 15;
        const sinIva = v.precio_centavos / (1 + tasa / 100);
        return { producto: p.nombre, categoria: p.categoria, tamano: v.tamano, precio: v.precio_centavos, costo: v.costo_centavos, receta: v.formula_pendiente ? "Pendiente" : "Aprobada",
          margen_pct: v.costo_centavos == null || !sinIva ? null : Math.round(((sinIva - v.costo_centavos) / sinIva) * 1000) / 10 };
      }));
      const sinCosto = filas.filter((x) => x.costo == null).length;
      return { ...base, estado: sinCosto ? "incompleto" : "completo",
        columnas: [col("producto", "Producto"), col("categoria", "Categoría"), col("tamano", "Tamaño"), col("receta", "Receta"), col("precio", "Precio con IVA", "usd"), col("costo", "Costo de receta", "usd"), col("margen_pct", "Margen teórico %", "pct")],
        filas, notas: [`Costo con la masa por defecto y sin extras, al costo promedio actual de cada insumo. Margen teórico sobre el precio sin el IVA de la tarifa del producto.${sinCosto ? ` ${sinCosto} variante(s) sin receta aprobada o sin costo de insumo: no se calcula su margen.` : ""}`] };
    }
    case "estado_resultados": return estadoResultados(f, base);
    case "consumo_insumos": {
      const filas = await q(`select i.codigo, i.nombre, i.unidad, -sum(k.cantidad) filter (where k.tipo = 'consumo') consumido, coalesce(sum(k.cantidad) filter (where k.tipo = 'recuperacion'), 0) recuperado,
          sum(-k.cantidad * k.costo_unitario) costo, count(*) filter (where k.costo_unitario is null) sin_costo
        from kardex k join insumos i on i.id = k.insumo_id where k.tipo in ('consumo','recuperacion') and k.pedido_id is not null and ${enRango("k.en")}
        group by i.codigo, i.nombre, i.unidad order by costo desc nulls last`, R);
      const sinCosto = filas.some((x) => Number(x.sin_costo));
      return { ...base, estado: sinCosto ? "incompleto" : "completo",
        columnas: [col("codigo", "Código"), col("nombre", "Insumo"), col("unidad", "Unidad"), col("consumido", "Consumido", "cantidad"), col("recuperado", "Recuperado", "cantidad"), col("costo", "Costo neto", "usd")],
        filas: conTotales(filas.map((x) => ({ ...x, costo: x.costo == null ? null : Math.round(Number(x.costo)) })), ["costo"], "codigo") };
    }
    case "inventario": {
      const filas = await q(`select codigo, nombre, tipo, unidad, existencia, reservado, existencia - reservado libre, stock_minimo, costo_promedio,
          case when costo_promedio is null then null else round(existencia * costo_promedio) end valor,
          (select min(l.caduca_en) from lotes l where l.insumo_id = insumos.id and l.disponible > 0) proxima_caducidad
        from insumos where activo order by nombre`);
      const sinCosto = filas.filter((x) => x.costo_promedio == null).length;
      return { ...base, estado: sinCosto ? "incompleto" : "completo",
        columnas: [col("codigo", "Código"), col("nombre", "Insumo"), col("unidad", "Unidad"), col("existencia", "Existencia", "cantidad"), col("reservado", "Reservado", "cantidad"), col("libre", "Libre", "cantidad"), col("stock_minimo", "Mínimo", "cantidad"), col("proxima_caducidad", "Próxima caducidad", "fecha"), col("valor", "Valor al costo", "usd")],
        filas: conTotales(filas.map((x) => ({ ...x, bajo_minimo: Number(x.libre) < Number(x.stock_minimo) })), ["valor"], "codigo"),
        notas: [`Foto actual (no depende del período).${sinCosto ? ` ${sinCosto} insumo(s) sin costo: su valor no se suma.` : ""}`] };
    }
    case "kardex": {
      const params: unknown[] = [...R];
      const u = f.usuario_id ? (params.push(f.usuario_id), ` and k.usuario_id = $${params.length}`) : "";
      const filas = await q(`select i.codigo, i.nombre, i.unidad, k.tipo, count(*)::int movimientos, sum(k.cantidad) cantidad, sum(k.cantidad * k.costo_unitario) valor
        from kardex k join insumos i on i.id = k.insumo_id where ${enRango("k.en")}${u} group by i.codigo, i.nombre, i.unidad, k.tipo order by i.nombre, k.tipo`, params);
      return { ...base, columnas: [col("codigo", "Código"), col("nombre", "Insumo"), col("unidad", "Unidad"), col("tipo", "Movimiento"), col("movimientos", "Movimientos", "numero"), col("cantidad", "Cantidad (+ entra, − sale)", "cantidad"), col("valor", "Valor", "usd")],
        filas: filas.map((x) => ({ ...x, valor: x.valor == null ? null : Math.round(Number(x.valor)) })), notas: ["El kardex es inmutable: cada fila resume movimientos reales registrados en el período."] };
    }
    case "mermas": {
      const params: unknown[] = [...R];
      const u = f.usuario_id ? (params.push(f.usuario_id), ` and m.usuario_id = $${params.length}`) : "";
      const filas = await q(`select m.origen, i.nombre, i.unidad, count(*)::int registros, sum(m.cantidad) cantidad, sum(m.costo_centavos) costo, count(*) filter (where m.costo_centavos is null)::int sin_costo
        from mermas m join insumos i on i.id = m.insumo_id where ${enRango("m.en")}${u} group by m.origen, i.nombre, i.unidad order by costo desc nulls last`, params);
      return { ...base, estado: filas.some((x) => x.sin_costo) ? "incompleto" : "completo",
        columnas: [col("origen", "Origen"), col("nombre", "Insumo"), col("unidad", "Unidad"), col("registros", "Registros", "numero"), col("cantidad", "Cantidad", "cantidad"), col("costo", "Costo", "usd")],
        filas: conTotales(filas.map((x) => ({ ...x, costo: x.costo == null ? null : Math.round(Number(x.costo)) })), ["costo"], "origen"),
        notas: ["Las mermas de origen «devolucion» y «modificacion» son informativas: su costo ya está en el costo de ventas del pedido y no se resta dos veces en el estado de resultados."] };
    }
    case "compras": {
      const params: unknown[] = [...R];
      const u = f.usuario_id ? (params.push(f.usuario_id), ` and c.creado_por = $${params.length}`) : "";
      const filas = await q(`select pv.nombre proveedor, count(*)::int ordenes, count(*) filter (where c.estado in ('recibida','recibida_parcial'))::int recibidas,
          count(*) filter (where c.estado = 'anulada')::int anuladas, coalesce(sum(c.total_centavos) filter (where c.estado <> 'anulada'), 0)::bigint total
        from compras c join proveedores pv on pv.id = c.proveedor_id where ${enRango("c.creado_en")}${u} group by pv.nombre order by total desc`, params);
      return { ...base, columnas: [col("proveedor", "Proveedor"), col("ordenes", "Órdenes", "numero"), col("recibidas", "Recibidas", "numero"), col("anuladas", "Anuladas", "numero"), col("total", "Importe (no anuladas)", "usd")], filas: conTotales(filas, ["ordenes", "total"], "proveedor") };
    }
    case "cuentas_pagar": {
      const filas = await q(`select c.numero, pv.nombre proveedor, c.documento_proveedor documento, c.recibido_en, c.total_centavos total,
          coalesce((select sum(g.monto_centavos) from gastos g where g.compra_id = c.id), 0)::bigint pagado
        from compras c join proveedores pv on pv.id = c.proveedor_id where c.estado in ('recibida','recibida_parcial') order by c.recibido_en`);
      const conSaldo = filas.map((x) => ({ ...x, saldo: Number(x.total) - Number(x.pagado) })).filter((x) => x.saldo !== 0);
      return { ...base, columnas: [col("numero", "Compra", "numero"), col("proveedor", "Proveedor"), col("documento", "Factura del proveedor"), col("recibido_en", "Recibida", "fecha"), col("total", "Total", "usd"), col("pagado", "Pagado", "usd"), col("saldo", "Saldo por pagar", "usd")],
        filas: conTotales(conSaldo, ["total", "pagado", "saldo"], "numero"), notas: ["Foto actual de compras recibidas con saldo. Pagado = gastos registrados con esa compra. Sin plazos de crédito cargados: no se calcula vencimiento."] };
    }
    case "arqueos": {
      const params: unknown[] = [...R];
      const u = f.usuario_id ? (params.push(f.usuario_id), ` and (t.abierto_por = $${params.length} or t.cerrado_por = $${params.length})`) : "";
      const filas = await q(`select t.numero, t.abierto_en, t.cerrado_en, ua.nombre abrio, uc.nombre cerro, t.fondo_inicial_centavos fondo, t.efectivo_esperado_centavos esperado, t.efectivo_contado_centavos contado,
          t.diferencia_centavos diferencia, (t.arqueo->>'diferencia_tarjeta_centavos')::bigint dif_tarjeta, t.observaciones
        from turnos_caja t left join usuarios ua on ua.id = t.abierto_por left join usuarios uc on uc.id = t.cerrado_por where ${enRango("t.abierto_en")}${u} order by t.abierto_en`, params);
      return { ...base, columnas: [col("numero", "Turno", "numero"), col("abierto_en", "Apertura", "fecha"), col("cerrado_en", "Cierre", "fecha"), col("abrio", "Abrió"), col("cerro", "Cerró"), col("fondo", "Fondo", "usd"),
        col("esperado", "Efectivo esperado", "usd"), col("contado", "Contado", "usd"), col("diferencia", "Diferencia", "usd"), col("dif_tarjeta", "Dif. lote tarjeta", "usd"), col("observaciones", "Observaciones")], filas: conTotales(filas, ["diferencia"], "numero") };
    }
    case "cobros_metodo": {
      const params: unknown[] = [...R], w: string[] = [];
      if (f.metodo) { params.push(f.metodo); w.push(`m.metodo = $${params.length}`); }
      if (f.usuario_id) { params.push(f.usuario_id); w.push(`m.usuario_id = $${params.length}`); }
      const filas = await q(`select m.metodo, u.nombre usuario, coalesce(sum(m.monto_centavos) filter (where m.tipo = 'venta'), 0)::bigint cobrado, count(*) filter (where m.tipo = 'venta')::int cobros,
          coalesce(sum(m.monto_centavos) filter (where m.tipo = 'reembolso'), 0)::bigint reembolsado
        from movimientos_caja m join usuarios u on u.id = m.usuario_id where m.tipo in ('venta','reembolso') and ${enRango("m.en")}${w.length ? ` and ${w.join(" and ")}` : ""}
        group by m.metodo, u.nombre order by m.metodo, u.nombre`, params);
      return { ...base, columnas: [col("metodo", "Forma de pago"), col("usuario", "Usuario"), col("cobros", "Cobros", "numero"), col("cobrado", "Cobrado", "usd"), col("reembolsado", "Reembolsado", "usd"), col("neto", "Neto", "usd")],
        filas: conTotales(filas.map((x) => ({ ...x, neto: Number(x.cobrado) - Number(x.reembolsado) })), ["cobros", "cobrado", "reembolsado", "neto"], "metodo"),
        notas: ["Solo cobros confirmados. Las transferencias avisadas por el cliente y aún no vistas en el banco no son ingreso."] };
    }
    case "comisiones": {
      const params: unknown[] = [...R];
      const c = f.canal ? (params.push(f.canal), ` and l.canal = $${params.length}`) : "";
      const filas = await q(`select l.canal, l.periodo_desde, l.periodo_hasta, l.venta_bruta_centavos bruta, l.comision_centavos comision, l.retenciones_centavos retenciones, l.otros_cargos_centavos otros,
          l.neto_esperado_centavos esperado, l.neto_recibido_centavos recibido
        from liquidaciones l where l.periodo_hasta >= $1::date and l.periodo_desde <= $2::date${c} order by l.periodo_desde`, params);
      const canal = (await rentabilidadPorCanal(f)).filter((x) => ["pedidosya", "ubereats"].includes(x.canal) && (!f.canal || x.canal === f.canal));
      const notas = canal.map((x) => `${x.canal}: ${x.pedidos} pedido(s) entregados en el período; comisión ${x.comision_fuente}${x.comision_centavos == null ? " (no calculable)" : ` $${(x.comision_centavos / 100).toFixed(2)}`}.`);
      return { ...base, estado: canal.some((x) => x.comision_pendiente) ? "incompleto" : canal.some((x) => x.comision_fuente === "estimada") ? "estimado" : "completo",
        columnas: [col("canal", "Plataforma"), col("periodo_desde", "Desde", "fecha"), col("periodo_hasta", "Hasta", "fecha"), col("bruta", "Venta bruta", "usd"), col("comision", "Comisión", "usd"), col("retenciones", "Retenciones", "usd"), col("otros", "Otros cargos", "usd"), col("esperado", "Neto esperado", "usd"), col("recibido", "Neto recibido", "usd")],
        filas, notas: [...notas, "Las integraciones con PedidosYa y Uber Eats están desactivadas: las liquidaciones se registran a mano."] };
    }
    case "devoluciones": {
      const w = pedidos(["canal"]);
      const params = [...R, ...w.params];
      const u = f.usuario_id ? (params.push(f.usuario_id), `$${params.length}`) : null;
      const filas = await q(`select * from (
          select d.creado_en en, 'Devolución ' || d.tipo tipo, p.numero pedido, p.canal, d.motivo, d.valor_centavos valor, d.reembolso_centavos reembolso, us.nombre usuario, d.tratamiento_fiscal detalle
            from devoluciones d join pedidos p on p.id = d.pedido_id join usuarios us on us.id = d.creado_por where ${enRango("d.creado_en")}${w.sql}${u ? ` and d.creado_por = ${u}` : ""}
          union all
          select pg.creado_en, 'Pago revertido', p.numero, p.canal, coalesce(pg.motivo_rechazo, ''), pg.monto_centavos, null, null, pg.metodo
            from pagos pg join pedidos p on p.id = pg.pedido_id where pg.estado = 'revertido' and ${enRango("pg.creado_en")}${w.sql}
          union all
          select p.cancelado_en, 'Pedido cancelado', p.numero, p.canal, coalesce(p.motivo_cancelacion, ''), p.total_centavos, null, null, p.estado_pago
            from pedidos p where p.estado = 'cancelado' and ${enRango("p.cancelado_en")}${w.sql}${u ? ` and p.creado_por = ${u}` : ""}
        ) x order by en`, params);
      return { ...base, columnas: [col("en", "Fecha", "fecha"), col("tipo", "Tipo"), col("pedido", "Pedido", "numero"), col("canal", "Canal"), col("motivo", "Motivo"), col("valor", "Valor", "usd"), col("reembolso", "Reembolsado", "usd"), col("usuario", "Usuario"), col("detalle", "Detalle")],
        filas, notas: ["El valor de un pedido cancelado no es venta (nunca se contó como ingreso); se muestra para control."] };
    }
    case "tiempos": {
      const w = pedidos(["canal", "modalidad"]);
      const filas = await q(`select p.canal, p.modalidad, count(*)::int pedidos,
          round(avg(extract(epoch from (p.listo_en - p.comanda_emitida_en)) / 60)::numeric, 1) cocina_prom,
          round((percentile_cont(0.9) within group (order by extract(epoch from (p.listo_en - p.comanda_emitida_en)) / 60))::numeric, 1) cocina_p90,
          round(avg(extract(epoch from (p.finalizado_en - p.listo_en)) / 60)::numeric, 1) entrega_prom,
          count(*) filter (where extract(epoch from (p.listo_en - p.comanda_emitida_en)) / 60 > p.eta_max)::int demorados
        from pedidos p where p.estado = 'finalizado' and p.comanda_emitida_en is not null and p.listo_en is not null and ${enRango("p.finalizado_en")}${w.sql}
        group by p.canal, p.modalidad order by p.canal, p.modalidad`, [...R, ...w.params]);
      return { ...base, columnas: [col("canal", "Canal"), col("modalidad", "Modalidad"), col("pedidos", "Pedidos medidos", "numero"), col("cocina_prom", "Cocina promedio", "minutos"), col("cocina_p90", "Cocina p90", "minutos"),
        col("entrega_prom", "Listo → entregado", "minutos"), col("demorados", "Sobre lo estimado", "numero")], filas: filas.map((x) => ({ ...x, cocina_prom: n(x.cocina_prom), cocina_p90: n(x.cocina_p90), entrega_prom: n(x.entrega_prom) })),
        notas: ["Cocina = de la comanda emitida a «listo» (hora del servidor). Solo pedidos entregados con ambos registros."] };
    }
  }
  throw falla("NO_ENCONTRADO", "Reporte no encontrado.");
}

const col = (clave: string, titulo: string, tipo: Tipo = "texto"): Columna => ({ clave, titulo, tipo });

/** Añade la fila «Total» con la suma de las columnas dadas (solo si hay más de una fila). */
function conTotales(filas: Record<string, unknown>[], sumar: string[], etiqueta: string) {
  if (filas.length < 2) return filas;
  const t: Record<string, unknown> = { [etiqueta]: "Total", _total: true };
  for (const k of sumar) t[k] = filas.reduce((s, f) => s + (f[k] == null ? 0 : Number(f[k])), 0);
  return [...filas, t];
}

/** §7 Inteligencia financiera: cada línea dice si es un dato, una estimación o si falta información. */
async function estadoResultados(f: Filtros, base: Omit<Reporte, "columnas" | "filas">): Promise<Reporte> {
  const r = await resumenFinanciero(f);
  const inc = r.resultado.estado === "incompleto";
  const L = (concepto: string, valor: number | null, fuente: "dato" | "estimado" | "incompleto" | "no_disponible", detalle = "") => ({ concepto, valor, fuente: { dato: "Registrado", estimado: "Estimado", incompleto: "Incompleto", no_disponible: "No disponible" }[fuente], detalle });
  const ingresoNeto = r.venta_realizada.base_neta_centavos - r.devoluciones_base_centavos;
  const costoVentas = r.costo.pedidos_sin_costo ? null : r.costo.real_centavos;
  const margenBruto = costoVentas == null ? null : ingresoNeto - costoVentas;
  const comision = r.comision_pendiente ? null : r.comisiones_centavos;
  const filas = [
    L("Ingresos brutos (ventas entregadas, con IVA)", r.venta_realizada.ingreso_con_iva_centavos, "dato", `${r.venta_realizada.pedidos} pedidos`),
    L("IVA incluido en las ventas", r.venta_realizada.iva_centavos, "dato", "Mismo cálculo por línea que la factura"),
    L("Ingresos netos de impuestos", r.venta_realizada.base_neta_centavos, "dato"),
    L("Descuentos del local", r.venta_realizada.descuentos_local_centavos, "dato", r.venta_realizada.aporte_plataforma_centavos ? `Aporte de plataforma aparte: $${(r.venta_realizada.aporte_plataforma_centavos / 100).toFixed(2)}` : ""),
    L("Devoluciones (base neta)", r.devoluciones_base_centavos, "dato", `${r.devoluciones_cantidad} devolución(es) · valor con IVA $${(r.devoluciones_centavos / 100).toFixed(2)}`),
    L("Ingresos netos después de devoluciones", ingresoNeto, "dato"),
    L("Costo de ventas (consumo real de insumos)", costoVentas, costoVentas == null ? "incompleto" : "dato", r.costo.pedidos_sin_costo ? `${r.costo.pedidos_sin_costo} venta(s) sin costo o sin consumo registrado` : "Lotes FEFO del kardex"),
    L("Margen bruto", margenBruto, margenBruto == null ? "incompleto" : "dato"),
    L("Comisiones de plataformas", comision, comision == null ? "incompleto" : r.comisiones.estimadas_centavos ? "estimado" : "dato",
      comision == null ? `${r.comisiones.pedidos_sin_comision} venta(s) sin contrato ni liquidación` : `Reales $${(r.comisiones.reales_centavos / 100).toFixed(2)} · estimadas $${(r.comisiones.estimadas_centavos / 100).toFixed(2)}`),
    L("Margen de contribución", r.margen_contribucion_centavos, r.margen_contribucion_centavos == null ? "incompleto" : r.resultado.estado === "estimado" ? "estimado" : "dato"),
    L("Mermas operativas", r.mermas_centavos, "dato", "Sin mermas de devolución o modificación (ya están en el costo de ventas)"),
    L("Gastos operativos registrados", r.gastos_centavos, "dato", r.gastos.map((g) => `${g.categoria} $${(g.total_centavos / 100).toFixed(2)}`).join(" · ") || "Ningún gasto registrado en el período"),
    L("Resultado operativo estimado", r.resultado_operativo_centavos, r.resultado_operativo_centavos == null ? "incompleto" : "estimado", "Estimación de gestión: no es un resultado contable"),
    L("Pendiente de cobro (ventas entregadas)", r.por_cobrar_centavos, "dato"),
    L("Ventas de plataformas por liquidar", r.plataformas_por_liquidar.ingreso_centavos, "dato", `${r.plataformas_por_liquidar.pedidos} pedido(s)`),
    L("Reservas de WhatsApp sin pago verificado (no son ingreso)", r.reservas_whatsapp_pendientes.importe_centavos, "dato", `${r.reservas_whatsapp_pendientes.cantidad} pedido(s)`),
  ];
  return { ...base, estado: inc ? "incompleto" : r.resultado.estado === "estimado" ? "estimado" : "completo",
    columnas: [col("concepto", "Concepto"), col("valor", "Importe", "usd"), col("fuente", "Fuente"), col("detalle", "Detalle")], filas,
    notas: [...(inc ? [`Datos faltantes: ${r.resultado.faltantes.join("; ")}. Las líneas afectadas no se calculan.`] : []),
      "Informe operativo de gestión. No reemplaza la contabilidad ni la declaración tributaria; la utilidad mostrada es una estimación."] };
}
