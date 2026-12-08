"use client";
// Proveedores, órdenes de compra y recepción por lotes con caducidad (alimenta el costo promedio de cada insumo).
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { cantidad, fecha, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, EntradaDolares, ErrorCarga, Insignia, Panel, Pestanas, Vacio } from "@/components/ui";

type Item = { id: string; insumo_id: string; insumo: string; unidad: string; cantidad: string; cantidad_recibida: string; costo_total_centavos: string };
type Compra = { id: string; numero: number; proveedor: string; estado: string; documento_proveedor: string | null; total_centavos: string; creado_en: string; recibido_en: string | null; items: Item[] | null };
type Datos = { proveedores: { id: string; nombre: string; ruc: string | null; contacto: string | null; telefono: string | null; email: string | null; activo: boolean }[]; compras: Compra[]; insumos: { id: string; nombre: string; unidad: string; existencia: string; stock_minimo: string }[] };
const ESTADO: Record<string, string> = { borrador: "Borrador", enviada: "Por recibir", recibida_parcial: "Recibida en parte", recibida: "Recibida", anulada: "Anulada" };

export function Compras() {
  const { datos, error, recargar } = useDatos<Datos>("/api/compras");
  const [vista, setVista] = useState<"ordenes" | "proveedores">("ordenes");
  const [forma, setForma] = useState<null | "orden" | "proveedor">(null);
  const [recibir, setRecibir] = useState<Compra | null>(null);
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const sugerir = datos.insumos.filter((i) => Number(i.existencia) < Number(i.stock_minimo));
  return (
    <div>
      <Encabezado titulo="Compras" descripcion="Pide a proveedores y recibe por lotes: cada recepción actualiza existencias, caducidades y costo promedio."
        acciones={<><Boton onClick={() => setForma("proveedor")}>Nuevo proveedor</Boton><Boton variante="primario" onClick={() => setForma("orden")}>Nueva orden de compra</Boton></>} />
      {sugerir.length > 0 && <p className="mb-4 text-[15px]">Bajo el mínimo: {sugerir.map((i) => i.nombre).join(", ")}.</p>}
      <Pestanas etiqueta="Vista" valor={vista} alCambiar={setVista} opciones={[{ valor: "ordenes", texto: "Órdenes" }, { valor: "proveedores", texto: "Proveedores", cuenta: datos.proveedores.length }]} />
      {vista === "ordenes" ? (datos.compras.length === 0 ? <Vacio titulo="Sin órdenes de compra" accion={<Boton variante="primario" onClick={() => setForma("orden")}>Nueva orden de compra</Boton>} /> :
        <div className="flex flex-col gap-3">{datos.compras.map((c) => (
          <Panel key={c.id} titulo={<>OC #{c.numero} · {c.proveedor}</>} acciones={<><Insignia tono={c.estado === "recibida" ? "albahaca" : "ambar"}>{ESTADO[c.estado]}</Insignia>{["enviada", "recibida_parcial"].includes(c.estado) && <Boton variante="primario" onClick={() => setRecibir(c)}>Recibir</Boton>}</>}>
            <ul className="text-[14px]">{(c.items ?? []).map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.insumo} · {cantidad(i.cantidad_recibida, i.unidad)} de {cantidad(i.cantidad, i.unidad)}</span><span className="num">{usd(i.costo_total_centavos)}</span></li>)}</ul>
            <p className="text-[13px] text-oregano mt-1">{fecha(c.creado_en)}{c.documento_proveedor ? ` · factura proveedor ${c.documento_proveedor}` : ""} · total {usd(c.total_centavos)}</p>
          </Panel>))}</div>) : (
        <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Proveedor</th><th>RUC</th><th>Contacto</th><th>Teléfono</th><th>Correo</th></tr></thead>
          <tbody>{datos.proveedores.map((p) => <tr key={p.id}><td className="font-semibold">{p.nombre}</td><td className="num">{p.ruc ?? "—"}</td><td>{p.contacto ?? "—"}</td><td className="num">{p.telefono ?? "—"}</td><td>{p.email ?? "—"}</td></tr>)}</tbody></table></div>
          <p className="text-[13px] text-oregano px-4 pb-3">Proveedores ficticios de demostración.</p></Panel>)}
      {forma === "proveedor" && <FormaProveedor alCerrar={() => setForma(null)} alListo={async () => { setForma(null); await recargar(); }} />}
      {forma === "orden" && <FormaOrden datos={datos} alCerrar={() => setForma(null)} alListo={async () => { setForma(null); await recargar(); }} />}
      {recibir && <FormaRecibir compra={recibir} alCerrar={() => setRecibir(null)} alListo={async () => { setRecibir(null); await recargar(); }} />}
    </div>
  );
}

function FormaProveedor({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ nombre: "", ruc: "", contacto: "", telefono: "", email: "" });
  const c = (k: keyof typeof d, t: string) => <Campo etiqueta={t}>{(id) => <input id={id} className="entrada" value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} />}</Campo>;
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Nuevo proveedor">
      <div className="grid grid-cols-2 gap-3">{c("nombre", "Nombre")}{c("ruc", "RUC")}{c("contacto", "Contacto")}{c("telefono", "Teléfono")}{c("email", "Correo")}</div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Proveedor guardado." onClick={async () => { await api("/api/compras", { accion: "proveedor", ...d }); await alListo(); }}>Guardar proveedor</Boton></div>
    </Dialogo>
  );
}

function FormaOrden({ datos, alCerrar, alListo }: { datos: Datos; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [prov, setProv] = useState(datos.proveedores[0]?.id ?? "");
  const [items, setItems] = useState<{ insumo_id: string; cantidad: string; costo: number | null }[]>([{ insumo_id: "", cantidad: "", costo: null }]);
  const total = items.reduce((s, i) => s + (i.costo ?? 0), 0);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Nueva orden de compra" ancho="max-w-2xl">
      <Campo etiqueta="Proveedor">{(id) => <select id={id} className="entrada" value={prov} onChange={(e) => setProv(e.target.value)}>{datos.proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>}</Campo>
      <div className="flex flex-col gap-2 mt-3">{items.map((it, i) => { const ins = datos.insumos.find((x) => x.id === it.insumo_id); return (
        <div key={i} className="grid grid-cols-[1fr_130px_130px] gap-2">
          <select aria-label={`Insumo ${i + 1}`} className="entrada" value={it.insumo_id} onChange={(e) => setItems((xs) => xs.map((x, j) => j === i ? { ...x, insumo_id: e.target.value } : x))}><option value="">Insumo</option>{datos.insumos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
          <div className="relative"><input aria-label={`Cantidad ${i + 1}`} inputMode="decimal" placeholder="Cantidad" className="entrada num pr-10" value={it.cantidad} onChange={(e) => setItems((xs) => xs.map((x, j) => j === i ? { ...x, cantidad: e.target.value.replace(",", ".") } : x))} /><span className="absolute right-3 top-2.5 text-oregano text-[14px]">{ins?.unidad}</span></div>
          <EntradaDolares aria-label={`Costo total ${i + 1}`} placeholder="Costo total $" centavos={it.costo} alCambiar={(c) => setItems((xs) => xs.map((x, j) => j === i ? { ...x, costo: c } : x))} />
        </div>); })}</div>
      <Boton variante="fantasma" className="mt-2" onClick={() => setItems((xs) => [...xs, { insumo_id: "", cantidad: "", costo: null }])}>Agregar línea</Boton>
      <p className="mt-2 font-semibold num">Total {usd(total)}</p>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" exito="Orden registrada." onClick={async () => { await api("/api/compras", { accion: "crear", proveedor_id: prov, items: items.filter((i) => i.insumo_id).map((i) => ({ insumo_id: i.insumo_id, cantidad: Number(i.cantidad), costo_total_centavos: i.costo ?? 0 })) }); await alListo(); }}>Registrar orden</Boton></div>
    </Dialogo>
  );
}

function FormaRecibir({ compra, alCerrar, alListo }: { compra: Compra; alCerrar: () => void; alListo: () => Promise<void> }) {
  const pend = (compra.items ?? []).filter((i) => Number(i.cantidad_recibida) < Number(i.cantidad));
  const [lineas, setLineas] = useState(pend.map((i) => ({ item_id: i.id, cantidad: String(Number(i.cantidad) - Number(i.cantidad_recibida)), caduca_en: "", lote: "" })));
  const [doc, setDoc] = useState(""), [gasto, setGasto] = useState(true);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={`Recibir OC #${compra.numero}`} ancho="max-w-2xl">
      <div className="flex flex-col gap-3">{pend.map((i, k) => (
        <fieldset key={i.id} className="rounded-lg border border-linea p-3"><legend className="px-1 font-semibold">{i.insumo}</legend>
          <div className="grid grid-cols-3 gap-2">
            <Campo etiqueta={`Recibido (${i.unidad})`}>{(id) => <input id={id} inputMode="decimal" className="entrada num" value={lineas[k].cantidad} onChange={(e) => setLineas((ls) => ls.map((l, j) => j === k ? { ...l, cantidad: e.target.value.replace(",", ".") } : l))} />}</Campo>
            <Campo etiqueta="Caducidad">{(id) => <input id={id} type="date" className="entrada" value={lineas[k].caduca_en} onChange={(e) => setLineas((ls) => ls.map((l, j) => j === k ? { ...l, caduca_en: e.target.value } : l))} />}</Campo>
            <Campo etiqueta="Lote del proveedor">{(id) => <input id={id} className="entrada" value={lineas[k].lote} onChange={(e) => setLineas((ls) => ls.map((l, j) => j === k ? { ...l, lote: e.target.value } : l))} />}</Campo>
          </div></fieldset>))}</div>
      <Campo etiqueta="Factura del proveedor" className="mt-3">{(id) => <input id={id} className="entrada num" value={doc} onChange={(e) => setDoc(e.target.value)} />}</Campo>
      <label className="flex items-center gap-2 mt-3"><input type="checkbox" className="size-5" checked={gasto} onChange={(e) => setGasto(e.target.checked)} />Registrar el valor recibido como gasto de insumos</label>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" exito="Recepción registrada: existencias y lotes actualizados." onClick={async () => { await api("/api/compras", { accion: "recibir", compra_id: compra.id, documento_proveedor: doc || undefined, registrar_gasto: gasto, lineas: lineas.map((l) => ({ ...l, cantidad: Number(l.cantidad), caduca_en: l.caduca_en || null })) }); await alListo(); }}>Registrar recepción</Boton></div>
    </Dialogo>
  );
}
