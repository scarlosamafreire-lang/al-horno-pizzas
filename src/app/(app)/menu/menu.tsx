"use client";
// Menú: productos, precios por tamaño, margen teórico según la receta aprobada y disponibilidad real.
// Los precios de demostración son ficticios; los reales los define el negocio. Cada cambio de precio queda auditado.
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, EntradaDolares, ErrorCarga, Insignia, Nota, Panel, Vacio } from "@/components/ui";
import { usePuede } from "@/components/marco";

type Variante = { tamano_id: string | null; tamano: string; precio_centavos: number; formula_pendiente: boolean; disponibles: number; costo_centavos: number | null };
type Producto = { id: string; codigo: string; nombre: string; descripcion: string; categoria: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean; activo: boolean; variantes: Variante[]; disponible: boolean; iva_codigo: string; codigo_auxiliar: string | null; codigo_barras: string | null; unidad: string; mostrar_pos: boolean; sin_inventario: boolean; ingredientes_incluidos: number };
type Datos = { productos: Producto[]; tamanos: { id: string; nombre: string }[]; categorias: { id: string; nombre: string }[]; extras: { id: string; nombre: string; activo: boolean; precios: { tamano_id: string; precio_centavos: number }[] }[] };

const IVA: Record<string, string> = { "4": "IVA 15 %", "0": "IVA 0 %", "5": "IVA 5 %", "8": "IVA 8 %", "10": "IVA 13 %", "6": "No objeto de IVA", "7": "Exento de IVA" };
const UNIDADES = ["unidad", "porción", "litro", "botella", "lata", "caja", "servicio"];

export function Menu() {
  const { datos, error, recargar } = useDatos<Datos>("/api/catalogo", { vivo: true });
  const [forma, setForma] = useState<Producto | "nuevo" | null>(null);
  const puede = usePuede();
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const grupos = datos.categorias.map((c) => ({ ...c, productos: datos.productos.filter((p) => p.categoria === c.nombre) })).filter((g) => g.productos.length);
  return (
    <div>
      <Encabezado titulo="Menú y precios" descripcion="Disponibilidad calculada con las existencias libres y la receta aprobada de cada tamaño." acciones={puede("menu.gestionar") && <Boton variante="primario" onClick={() => setForma("nuevo")}>Nuevo producto</Boton>} />
      <div className="mb-5"><Nota>Sin receta aprobada, un producto no se puede vender. Los cambios de precio quedan en la auditoría con el valor anterior.</Nota></div>
      {!grupos.length && <Vacio titulo="Sin productos" />}
      <div className="flex flex-col gap-5">{grupos.map((g) => <Panel key={g.id} titulo={g.nombre} sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
        <thead><tr><th>Producto</th><th>Tamaño</th><th className="der">Precio</th><th className="der">Costo receta</th><th className="der">Margen</th><th className="der">Se pueden hacer</th><th>Estado</th><th></th></tr></thead>
        <tbody>{g.productos.flatMap((p) => p.variantes.map((v, i) => { const m = v.costo_centavos == null ? null : (v.precio_centavos - v.costo_centavos) / v.precio_centavos; return (
          <tr key={`${p.id}-${v.tamano_id}`} className={!p.activo ? "opacity-60" : ""}>
            {i === 0 && <td rowSpan={p.variantes.length} className="align-top"><span className="font-semibold">{p.nombre}</span><span className="block num text-[12px] text-oregano">{p.codigo}{p.codigo_auxiliar ? ` · aux. ${p.codigo_auxiliar}` : ""}{p.iva_codigo !== "4" ? ` · ${IVA[p.iva_codigo] ?? "IVA " + p.iva_codigo}` : ""}{!p.mostrar_pos ? " · oculto en Vender" : ""}{p.sin_inventario ? " · servicio o cargo" : ""}{p.ingredientes_incluidos ? ` · ${p.ingredientes_incluidos} ingredientes incluidos` : ""}</span></td>}
            <td>{v.tamano}</td><td className="der">{usd(v.precio_centavos)}</td><td className="der">{v.costo_centavos == null ? "—" : usd(v.costo_centavos)}</td>
            <td className={`der ${m != null && m < 0.6 ? "text-pomodoro font-semibold" : ""}`}>{m == null ? "—" : `${Math.round(m * 100)} %`}</td>
            <td className="der">{v.formula_pendiente ? "—" : v.disponibles}</td>
            <td>{!p.activo ? <Insignia>Inactivo</Insignia> : v.formula_pendiente ? <Insignia tono="ambar">Sin receta</Insignia> : v.disponibles === 0 ? <Insignia tono="pomodoro">Agotado</Insignia> : <Insignia tono="albahaca">A la venta</Insignia>}</td>
            {i === 0 && <td rowSpan={p.variantes.length} className="align-top text-right">{puede("menu.gestionar") && <Boton variante="fantasma" onClick={() => setForma(p)}>Editar</Boton>}</td>}
          </tr>); }))}</tbody></table></div></Panel>)}</div>
      {forma && <FormaProducto p={forma === "nuevo" ? null : forma} datos={datos} alCerrar={() => setForma(null)} alListo={async () => { setForma(null); await recargar(); }} />}
    </div>
  );
}

function FormaProducto({ p, datos, alCerrar, alListo }: { p: Producto | null; datos: Datos; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ codigo: p?.codigo ?? "", nombre: p?.nombre ?? "", descripcion: p?.descripcion ?? "", categoria_id: datos.categorias.find((c) => c.nombre === p?.categoria)?.id ?? datos.categorias[0]?.id ?? "",
    usa_tamano: p?.usa_tamano ?? true, usa_masa: p?.usa_masa ?? true, admite_extras: p?.admite_extras ?? true, activo: p?.activo ?? true,
    codigo_auxiliar: p?.codigo_auxiliar ?? "", codigo_barras: p?.codigo_barras ?? "", unidad: p?.unidad ?? "unidad", iva_codigo: p?.iva_codigo ?? "4", mostrar_pos: p?.mostrar_pos ?? true, sin_inventario: p?.sin_inventario ?? false, ingredientes_incluidos: p?.ingredientes_incluidos ?? 0 });
  const [precios, setPrecios] = useState<Record<string, number | null>>(() => Object.fromEntries((p?.variantes ?? []).map((v) => [v.tamano_id ?? "unico", v.precio_centavos])));
  const claves = d.usa_tamano ? datos.tamanos.map((t) => ({ k: t.id, t: t.nombre })) : [{ k: "unico", t: "Precio único" }];
  const marcar = (k: "usa_tamano" | "usa_masa" | "admite_extras" | "activo" | "mostrar_pos" | "sin_inventario", t: string) => <label className="flex items-center gap-2 min-h-11"><input type="checkbox" className="size-5" checked={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.checked })} />{t}</label>;
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={p ? `Editar ${p.nombre}` : "Nuevo producto"}>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombre">{(id) => <input id={id} className="entrada" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />}</Campo>
        <Campo etiqueta="Código">{(id) => <input id={id} className="entrada num uppercase" value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value.toUpperCase() })} />}</Campo>
        <Campo etiqueta="Categoría">{(id) => <select id={id} className="entrada" value={d.categoria_id} onChange={(e) => setD({ ...d, categoria_id: e.target.value })}>{datos.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>}</Campo>
        <Campo etiqueta="Descripción">{(id) => <input id={id} className="entrada" value={d.descripcion} onChange={(e) => setD({ ...d, descripcion: e.target.value })} />}</Campo>
        <Campo etiqueta="Código auxiliar" ayuda="El código del producto en Contífico u otro sistema.">{(id) => <input id={id} className="entrada num" value={d.codigo_auxiliar} onChange={(e) => setD({ ...d, codigo_auxiliar: e.target.value })} />}</Campo>
        <Campo etiqueta="Código de barras">{(id) => <input id={id} className="entrada num" inputMode="numeric" value={d.codigo_barras} onChange={(e) => setD({ ...d, codigo_barras: e.target.value })} />}</Campo>
        <Campo etiqueta="Unidad">{(id) => <select id={id} className="entrada" value={d.unidad} onChange={(e) => setD({ ...d, unidad: e.target.value })}>{UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}{!UNIDADES.includes(d.unidad) && <option value={d.unidad}>{d.unidad}</option>}</select>}</Campo>
        <Campo etiqueta="Ingredientes incluidos a elegir" ayuda="Ej.: «Crea tu pizza» incluye 2. 0 = ninguno.">{(id) => <select id={id} className="entrada" value={d.ingredientes_incluidos} onChange={(e) => setD({ ...d, ingredientes_incluidos: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select>}</Campo>
        <Campo etiqueta="IVA">{(id) => <select id={id} className="entrada" value={d.iva_codigo} onChange={(e) => setD({ ...d, iva_codigo: e.target.value })}>{Object.entries(IVA).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
      </div>
      <div className="grid grid-cols-2 gap-x-3 mt-2">{marcar("usa_tamano", "Se vende por tamaños")}{marcar("usa_masa", "Elige masa")}{marcar("admite_extras", "Admite extras")}{marcar("activo", "A la venta")}{marcar("mostrar_pos", "Se muestra en Vender")}{marcar("sin_inventario", "No descuenta inventario (servicio o cargo)")}</div>
      <fieldset className="mt-3"><legend className="font-semibold mb-1">Precios (USD, IVA incluido)</legend>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{claves.map((c) => <Campo key={c.k} etiqueta={c.t}>{(id) => <EntradaDolares id={id} centavos={precios[c.k] ?? null} alCambiar={(v) => setPrecios({ ...precios, [c.k]: v })} />}</Campo>)}</div>
      </fieldset>
      <p className="text-[13px] text-oregano mt-2">Un tamaño sin precio no se vende. El cambio de precio queda en la auditoría con el valor anterior.</p>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" exito="Producto guardado." onClick={async () => {
          const lista = claves.filter((c) => (precios[c.k] ?? 0) > 0).map((c) => ({ tamano_id: c.k === "unico" ? null : c.k, precio_centavos: precios[c.k]! }));
          await api("/api/catalogo", { id: p?.id, ...d, codigo_auxiliar: d.codigo_auxiliar || null, codigo_barras: d.codigo_barras || null, precios: lista }); await alListo(); }}>Guardar producto</Boton></div>
    </Dialogo>
  );
}
