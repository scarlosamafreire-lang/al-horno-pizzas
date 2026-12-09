"use client";
// Centro de reportes (AHP-004 §6-§7). Un catálogo agrupado a la izquierda; a la derecha los filtros que aplican al
// reporte elegido, la tabla con datos reales de la base y la exportación a Excel, PDF o CSV. Un reporte con datos
// faltantes lo dice en su cabecera: nunca se completa con ceros.
import { useMemo, useState } from "react";
import { useDatos } from "@/lib/cliente";
import { CANAL, MODALIDAD, cantidad as fmtCantidad, fecha, hoyEc, pct, usd } from "@/lib/etiquetas";
import { Campo, Cargando, Encabezado, ErrorCarga, Insignia, Nota, Panel, Vacio } from "@/components/ui";

type Item = { id: string; grupo: string; titulo: string; descripcion: string; filtros: string[] };
type Opciones = { productos: { id: string; nombre: string }[]; categorias: { id: string; nombre: string }[]; usuarios: { id: string; nombre: string }[] };
type Columna = { clave: string; titulo: string; tipo: "texto" | "usd" | "numero" | "pct" | "cantidad" | "fecha" | "minutos" };
type Reporte = { id: string; titulo: string; columnas: Columna[]; filas: Record<string, unknown>[]; notas: string[]; estado: "completo" | "incompleto" | "estimado"; filtros_aplicados: string[]; filtros_no_aplican: string[] };

const primerDia = () => `${hoyEc().slice(0, 8)}01`;
const ESTADO = { completo: { tono: "albahaca", texto: "Datos completos" }, estimado: { tono: "ambar", texto: "Incluye estimaciones" }, incompleto: { tono: "pomodoro", texto: "Faltan datos" } } as const;

function celda(v: unknown, c: Columna) {
  if (v == null || v === "") return <span className="text-oregano">—</span>;
  switch (c.tipo) {
    case "usd": return usd(Number(v));
    case "pct": return pct(Number(v));
    case "numero": return Number(v).toLocaleString("es-EC");
    case "cantidad": return fmtCantidad(Number(v), "").trim();
    case "minutos": return `${Number(v).toLocaleString("es-EC", { maximumFractionDigits: 1 })} min`;
    case "fecha": return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? fecha(`${v}T12:00:00-05:00`) : fecha(String(v));
    default: return CANAL[String(v)] ?? MODALIDAD[String(v)] ?? (typeof v === "boolean" ? (v ? "Sí" : "No") : String(v));
  }
}

export function Reportes() {
  const cat = useDatos<{ catalogo: Item[]; opciones: Opciones; demostracion: boolean }>("/api/reportes");
  const [id, setId] = useState("ventas_periodo");
  const [f, setF] = useState({ desde: primerDia(), hasta: hoyEc(), canal: "", modalidad: "", producto_id: "", categoria_id: "", usuario_id: "", metodo: "", agrupar: "dia" });
  const def = cat.datos?.catalogo.find((c) => c.id === id);
  // solo viajan los filtros que el reporte usa: lo demás no se envía (y el servidor lo informaría como «no aplica»)
  const consulta = useMemo(() => {
    const p = new URLSearchParams({ id, desde: f.desde, hasta: f.hasta });
    for (const k of def?.filtros ?? []) { const v = f[k as keyof typeof f]; if (v) p.set(k, v); }
    return p.toString();
  }, [id, f, def]);
  const rep = useDatos<{ reporte: Reporte }>(def ? `/api/reportes?${consulta}` : null);
  if (cat.error && !cat.datos) return <ErrorCarga error={cat.error} reintentar={cat.recargar} />;
  if (!cat.datos) return <Cargando />;
  const grupos = [...new Set(cat.datos.catalogo.map((c) => c.grupo))];
  const usa = (k: string) => def?.filtros.includes(k);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const r = rep.datos?.reporte;
  const numerica = (c: Columna) => ["usd", "numero", "pct", "cantidad", "minutos"].includes(c.tipo);

  return (
    <div>
      <Encabezado titulo="Reportes" descripcion={cat.datos.demostracion ? "Datos de la base de demostración (ficticios). Cada exportación lleva filtros, fecha, responsable y la marca DEMOSTRACIÓN." : "Datos de la base del negocio."} />
      <div className="grid lg:grid-cols-[260px_1fr] gap-5 items-start">
        <nav aria-label="Catálogo de reportes" className="flex flex-col gap-4 lg:sticky lg:top-4">
          {grupos.map((g) => (
            <section key={g}>
              <h2 className="condensada uppercase text-[13px] tracking-wide text-oregano mb-1">{g}</h2>
              <ul className="flex flex-col">{cat.datos!.catalogo.filter((c) => c.grupo === g).map((c) => (
                <li key={c.id}><button onClick={() => setId(c.id)} aria-current={c.id === id ? "page" : undefined}
                  className={`w-full text-left rounded-[10px] px-3 py-2 text-[15px] ${c.id === id ? "bg-carbon text-papel font-semibold" : "hover:bg-harina-2"}`}>{c.titulo}</button></li>))}</ul>
            </section>))}
        </nav>

        <div className="flex flex-col gap-4 min-w-0">
          <Panel titulo={def?.titulo} acciones={r && <div className="flex flex-wrap gap-2" aria-label="Exportar">
            {(["xlsx", "pdf", "csv"] as const).map((x) => <a key={x} className="min-h-10 px-3 inline-flex items-center rounded-[10px] border border-linea bg-papel font-semibold hover:bg-harina-2" href={`/api/reportes?${consulta}&formato=${x}`} download>
              {x === "xlsx" ? "Excel" : x.toUpperCase()}</a>)}</div>}>
            <p className="text-[14px] text-carbon-2 mb-3">{def?.descripcion}</p>
            <div className="flex flex-wrap items-end gap-2">
              <Campo etiqueta="Desde">{(i) => <input id={i} type="date" className="entrada min-h-10 py-1" value={f.desde} max={f.hasta} onChange={set("desde")} />}</Campo>
              <Campo etiqueta="Hasta">{(i) => <input id={i} type="date" className="entrada min-h-10 py-1" value={f.hasta} min={f.desde} onChange={set("hasta")} />}</Campo>
              {usa("agrupar") && <Campo etiqueta="Agrupar por">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.agrupar} onChange={set("agrupar")}><option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option></select>}</Campo>}
              {usa("canal") && <Campo etiqueta="Canal">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.canal} onChange={set("canal")}><option value="">Todos</option>{Object.entries(CANAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Campo>}
              {usa("modalidad") && <Campo etiqueta="Modalidad">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.modalidad} onChange={set("modalidad")}><option value="">Todas</option>{Object.entries(MODALIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Campo>}
              {usa("categoria_id") && <Campo etiqueta="Categoría">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.categoria_id} onChange={set("categoria_id")}><option value="">Todas</option>{cat.datos!.opciones.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>}
              {usa("producto_id") && <Campo etiqueta="Producto">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.producto_id} onChange={set("producto_id")}><option value="">Todos</option>{cat.datos!.opciones.productos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>}
              {usa("usuario_id") && <Campo etiqueta="Usuario">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.usuario_id} onChange={set("usuario_id")}><option value="">Todos</option>{cat.datos!.opciones.usuarios.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>}
              {usa("metodo") && <Campo etiqueta="Forma de pago">{(i) => <select id={i} className="entrada min-h-10 py-1" value={f.metodo} onChange={set("metodo")}><option value="">Todas</option><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option><option value="transferencia">Transferencia</option></select>}</Campo>}
            </div>
          </Panel>

          {rep.error && !rep.datos ? <ErrorCarga error={rep.error} reintentar={rep.recargar} /> : !r ? <Cargando /> : (
            <Panel sinRelleno titulo={<span className="flex flex-wrap items-center gap-2">{r.filas.filter((x) => !x._total).length} fila{r.filas.length === 1 ? "" : "s"}<Insignia tono={ESTADO[r.estado].tono}>{ESTADO[r.estado].texto}</Insignia></span>}>
              {r.filas.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Tabla: ${r.titulo}`}><table className="tabla">
                <thead><tr>{r.columnas.map((c) => <th key={c.clave} className={numerica(c) ? "der" : ""}>{c.titulo}</th>)}</tr></thead>
                <tbody>{r.filas.map((fila, k) => <tr key={k} className={fila._total ? "font-semibold border-t-2 border-carbon" : ""}>{r.columnas.map((c) => <td key={c.clave} className={numerica(c) ? "der num" : ""}>{fila._total && fila[c.clave] == null ? "" : celda(fila[c.clave], c)}</td>)}</tr>)}</tbody>
              </table></div> : <Vacio titulo="Sin datos para estos filtros" texto="Prueba con otro período o quita algún filtro." />}
              <div className="px-4 pb-4 pt-2 flex flex-col gap-2">
                {r.notas.map((n) => <p key={n} className="text-[13px] text-carbon-2">{n}</p>)}
                {r.estado === "incompleto" && <Nota tono="pomodoro">Las cifras que dependen de datos faltantes no se calculan. Completa los datos indicados para obtener el resultado.</Nota>}
              </div>
            </Panel>)}
        </div>
      </div>
    </div>
  );
}
