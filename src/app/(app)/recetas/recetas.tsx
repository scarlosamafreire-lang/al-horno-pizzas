"use client";
// Recetas: fórmulas de la propietaria (o su delegado), versionadas. Una versión aprobada no se edita: se crea otra.
// Los pedidos ya emitidos conservan la fórmula con la que se produjeron.
import { useMemo, useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { MODALIDAD, cantidad, fecha, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, ErrorCarga, Insignia, Nota, Panel, Vacio } from "@/components/ui";
import { usePuede } from "@/components/marco";

type Version = { id: string; version: number; estado: string; rendimiento: string; rendimiento_unidad: string; notas?: string; creado_en?: string; aprobado_en: string | null };
type Receta = { id: string; nombre: string; clase: string; producto: string | null; masa: string | null; extra: string | null; tamano: string | null; modalidad: string | null; aprobada: Version | null; versiones: Version[] | null };
type Comp = { version_id: string; insumo_id: string | null; subreceta_id: string | null; cantidad: string; merma_pct: string; insumo: string | null; unidad: string | null; costo_promedio: string | null; subreceta: string | null };
type Insumo = { id: string; codigo: string; nombre: string; unidad: string; tipo: string; costo_promedio: string | null };
type Datos = { recetas: Receta[]; componentes: Comp[]; insumos: Insumo[]; productos: { id: string; nombre: string }[]; masas: { id: string; nombre: string }[]; extras: { id: string; nombre: string }[]; tamanos: { id: string; nombre: string }[] };
const CLASES: [string, string][] = [["producto", "Pizzas y productos"], ["masa", "Masas"], ["extra", "Extras"], ["empaque", "Empaques"], ["subreceta", "Subrecetas"]];

export function Recetas() {
  const { datos, error, recargar } = useDatos<Datos>("/api/recetas");
  const [sel, setSel] = useState<string | null>(null);
  const [editar, setEditar] = useState(false);
  const [nueva, setNueva] = useState(false);
  const [simular, setSimular] = useState(false);
  const puede = usePuede();
  const gestiona = puede("recetas.gestionar");
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const r = datos.recetas.find((x) => x.id === (sel ?? datos.recetas[0]?.id));
  const titulo = (x: Receta) => x.clase === "producto" ? `${x.producto}${x.tamano ? ` · ${x.tamano}` : ""}` : x.clase === "masa" ? `${x.masa} · ${x.tamano}` : x.clase === "extra" ? `${x.extra} · ${x.tamano}` : x.clase === "empaque" ? `${x.tamano} · ${MODALIDAD[x.modalidad ?? ""]}` : x.nombre;
  return (
    <div>
      <Encabezado titulo="Recetas" descripcion={gestiona ? "Define con qué insumos y cantidades se produce cada cosa. Con la fórmula aprobada el sistema calcula disponibilidad, costo y consumo al emitir cada comanda." : "Consulta de fórmulas aprobadas. Solo la propietaria o su delegado pueden cambiarlas."}
        acciones={<><Boton onClick={() => setSimular(true)}>Calcular consumo y costo</Boton>{gestiona && <Boton variante="primario" onClick={() => setNueva(true)}>Nueva receta</Boton>}</>} />
      <Nota>Fórmulas, cantidades y costos de demostración: deben reemplazarse por las de la propietaria antes de operar.</Nota>
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-5 mt-5 [&>*]:min-w-0">
        <nav aria-label="Recetas" className="flex flex-col gap-4 max-h-80 overflow-y-auto lg:max-h-[calc(100dvh-14rem)] pr-1">
          {CLASES.map(([c, t]) => {
            const rs = datos.recetas.filter((x) => x.clase === c);
            if (!rs.length) return null;
            return <div key={c}><p className="text-[13px] font-semibold text-oregano mb-1">{t}</p>
              <ul className="flex flex-col gap-0.5">{rs.map((x) => (
                <li key={x.id}><button onClick={() => { setSel(x.id); setEditar(false); }} aria-current={r?.id === x.id || undefined} className={`w-full text-left rounded-lg px-3 py-2 flex items-center justify-between gap-2 ${r?.id === x.id ? "bg-papel border border-linea font-semibold" : "hover:bg-harina-2"}`}>
                  <span className="truncate">{titulo(x)}</span>{x.aprobada ? <span className="text-[12px] text-oregano num">v{x.aprobada.version}</span> : <Insignia tono="pomodoro">Sin aprobar</Insignia>}</button></li>))}</ul></div>;
          })}
        </nav>
        {r ? <Detalle receta={r} titulo={titulo(r) ?? r.nombre} datos={datos} gestiona={gestiona} editar={editar} setEditar={setEditar} recargar={recargar} /> : <Vacio titulo="Sin recetas" />}
      </div>
      {nueva && <NuevaReceta datos={datos} alCerrar={() => setNueva(false)} alCrear={async (id) => { setNueva(false); await recargar(); setSel(id); setEditar(true); }} />}
      {simular && <Simulador datos={datos} alCerrar={() => setSimular(false)} />}
    </div>
  );
}

function Detalle({ receta: r, titulo, datos, gestiona, editar, setEditar, recargar }: { receta: Receta; titulo: string; datos: Datos; gestiona: boolean; editar: boolean; setEditar: (b: boolean) => void; recargar: () => Promise<void> }) {
  const borrador = r.versiones?.find((v) => v.estado === "borrador");
  const [ver, setVer] = useState<string | null>(null);
  const vista = r.versiones?.find((v) => v.id === ver) ?? borrador ?? r.aprobada;
  const comps = datos.componentes.filter((c) => c.version_id === vista?.id);
  const costo = comps.every((c) => c.insumo_id && c.costo_promedio != null) ? comps.reduce((s, c) => s + (Number(c.cantidad) / (1 - Number(c.merma_pct) / 100)) * Number(c.costo_promedio), 0) : null;
  if (editar) return <Editor receta={r} titulo={titulo} base={comps} datos={datos} rendimientoBase={vista} alCerrar={() => setEditar(false)} alGuardar={async () => { setEditar(false); await recargar(); }} />;
  return (
    <Panel titulo={<span className="condensada text-[1.7rem] uppercase">{titulo}</span>} acciones={gestiona && <>
      {borrador && <Boton variante="primario" exito="Versión aprobada. Los próximos pedidos usan esta fórmula." onClick={async () => { await api("/api/recetas", { accion: "aprobar", version_id: borrador.id }); await recargar(); }}>Aprobar borrador v{borrador.version}</Boton>}
      <Boton onClick={() => setEditar(true)}>{borrador ? "Rehacer borrador" : "Crear nueva versión"}</Boton></>}>
      <div className="flex flex-wrap gap-2 mb-3">
        {(r.versiones ?? []).map((v) => <button key={v.id} aria-pressed={vista?.id === v.id} onClick={() => setVer(v.id)} className={`rounded-full px-3 min-h-9 text-[14px] border ${vista?.id === v.id ? "bg-carbon text-papel border-carbon" : "border-linea"}`}>
          v{v.version} · {v.estado === "aprobada" ? "vigente" : v.estado}</button>)}
      </div>
      {!vista ? <Vacio titulo="Esta receta no tiene fórmula" texto="Sin fórmula aprobada el producto no se puede vender: el sistema no sabría qué insumos descontar." /> : <>
        {vista.estado === "borrador" && <div className="mb-3"><Nota>Borrador: aún no se usa en pedidos. Revísalo y apruébalo.</Nota></div>}
        {r.clase === "subreceta" && <p className="mb-2">Rinde <strong className="num">{cantidad(vista.rendimiento, vista.rendimiento_unidad)}</strong>. Al usarla en otra receta se descuenta en proporción.</p>}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Componente</th><th className="der">Cantidad neta</th><th className="der">Merma estándar</th><th className="der">Cantidad bruta</th><th className="der">Costo</th></tr></thead>
          <tbody>{comps.map((c, i) => { const bruta = Number(c.cantidad) / (1 - Number(c.merma_pct) / 100); return (
            <tr key={i}><td>{c.insumo ?? <><Insignia tono="cielo">Subreceta</Insignia> {c.subreceta}</>}</td><td className="der">{cantidad(c.cantidad, c.unidad ?? "g")}</td><td className="der">{Number(c.merma_pct)} %</td>
              <td className="der">{cantidad(Math.round(bruta * 1000) / 1000, c.unidad ?? "g")}</td><td className="der">{c.costo_promedio == null ? (c.subreceta_id ? "Según subreceta" : "Sin costo") : usd(Math.round(bruta * Number(c.costo_promedio)))}</td></tr>); })}</tbody></table></div>
        {costo != null && <p className="mt-3 font-semibold">Costo de insumos directos: <span className="num">{usd(Math.round(costo))}</span>{r.clase === "subreceta" ? ` por ${cantidad(vista.rendimiento, vista.rendimiento_unidad)}` : ""}</p>}
        <p className="text-[13px] text-oregano mt-2">{vista.aprobado_en ? `Aprobada el ${fecha(vista.aprobado_en)}.` : ""} {vista.notas}</p>
      </>}
    </Panel>
  );
}

function Editor({ receta: r, titulo, base, datos, rendimientoBase, alCerrar, alGuardar }: { receta: Receta; titulo: string; base: Comp[]; datos: Datos; rendimientoBase?: Version | null; alCerrar: () => void; alGuardar: () => Promise<void> }) {
  const [filas, setFilas] = useState(() => base.length ? base.map((c) => ({ origen: c.insumo_id ? `i:${c.insumo_id}` : `s:${c.subreceta_id}`, cantidad: c.cantidad, merma: c.merma_pct })) : [{ origen: "", cantidad: "", merma: "0" }]);
  const [rend, setRend] = useState(rendimientoBase?.rendimiento ?? "1");
  const [unidad, setUnidad] = useState(rendimientoBase?.rendimiento_unidad ?? "g");
  const [notas, setNotas] = useState("");
  const subrecetas = datos.recetas.filter((x) => x.clase === "subreceta" && x.id !== r.id);
  const unidadDe = (o: string) => o.startsWith("i:") ? datos.insumos.find((i) => i.id === o.slice(2))?.unidad ?? "" : o.startsWith("s:") ? datos.recetas.find((x) => x.id === o.slice(2))?.aprobada?.rendimiento_unidad ?? "g" : "";
  const guardar = async () => {
    await api("/api/recetas", { accion: "crear_version", receta_id: r.id, rendimiento: r.clase === "subreceta" ? Number(rend) : undefined, rendimiento_unidad: r.clase === "subreceta" ? unidad : undefined, notas,
      componentes: filas.filter((f) => f.origen).map((f) => ({ insumo_id: f.origen.startsWith("i:") ? f.origen.slice(2) : null, subreceta_id: f.origen.startsWith("s:") ? f.origen.slice(2) : null, cantidad: Number(f.cantidad), merma_pct: Number(f.merma || 0) })) });
    await alGuardar();
  };
  return (
    <Panel titulo={<span className="condensada text-[1.7rem] uppercase">Nueva versión · {titulo}</span>}>
      <p className="text-oregano mb-3">Cantidades netas por unidad producida (gramos, mililitros o unidades). La merma estándar suma lo que se pierde al preparar.</p>
      {r.clase === "subreceta" && <div className="grid grid-cols-2 gap-3 mb-4 max-w-md">
        <Campo etiqueta="Rinde">{(id) => <input id={id} inputMode="decimal" className="entrada num" value={rend} onChange={(e) => setRend(e.target.value)} />}</Campo>
        <Campo etiqueta="Unidad">{(id) => <select id={id} className="entrada" value={unidad} onChange={(e) => setUnidad(e.target.value)}><option value="g">g</option><option value="ml">ml</option><option value="und">und</option></select>}</Campo></div>}
      <div className="flex flex-col gap-2">
        {filas.map((f, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_120px_100px_auto] gap-2 items-end border-b border-linea pb-2 sm:border-0 sm:pb-0">
            <Campo className="col-span-2 sm:col-span-1" etiqueta={i === 0 ? "Insumo o subreceta" : ""}>{(id) => <select id={id} aria-label={`Componente ${i + 1}`} className="entrada" value={f.origen} onChange={(e) => setFilas((fs) => fs.map((x, j) => j === i ? { ...x, origen: e.target.value } : x))}>
              <option value="">Selecciona</option>
              <optgroup label="Insumos">{datos.insumos.map((x) => <option key={x.id} value={`i:${x.id}`}>{x.nombre} ({x.unidad})</option>)}</optgroup>
              {subrecetas.length > 0 && <optgroup label="Subrecetas">{subrecetas.map((x) => <option key={x.id} value={`s:${x.id}`}>{x.nombre}</option>)}</optgroup>}
            </select>}</Campo>
            <Campo etiqueta={i === 0 ? "Cantidad" : ""}>{(id) => <div className="relative"><input id={id} aria-label={`Cantidad ${i + 1}`} inputMode="decimal" className="entrada num pr-10" value={f.cantidad} onChange={(e) => setFilas((fs) => fs.map((x, j) => j === i ? { ...x, cantidad: e.target.value.replace(",", ".") } : x))} /><span className="absolute right-3 top-2.5 text-oregano text-[14px]">{unidadDe(f.origen)}</span></div>}</Campo>
            <Campo etiqueta={i === 0 ? "Merma %" : ""}>{(id) => <input id={id} aria-label={`Merma ${i + 1}`} inputMode="decimal" className="entrada num" value={f.merma} onChange={(e) => setFilas((fs) => fs.map((x, j) => j === i ? { ...x, merma: e.target.value.replace(",", ".") } : x))} />}</Campo>
            <button aria-label={`Quitar componente ${i + 1}`} className="min-h-11 px-3 rounded-lg text-pomodoro hover:bg-pomodoro-claro" onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}>Quitar</button>
          </div>))}
      </div>
      <Boton variante="fantasma" className="mt-2" onClick={() => setFilas((fs) => [...fs, { origen: "", cantidad: "", merma: "0" }])}>Agregar componente</Boton>
      <Campo etiqueta="Nota de la versión" className="mt-3">{(id) => <input id={id} className="entrada" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={300} placeholder="Qué cambió y por qué" />}</Campo>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Descartar</Boton><Boton variante="primario" exito="Borrador guardado. Apruébalo para usarlo en los pedidos." onClick={guardar}>Guardar borrador</Boton></div>
    </Panel>
  );
}

function NuevaReceta({ datos, alCerrar, alCrear }: { datos: Datos; alCerrar: () => void; alCrear: (id: string) => Promise<void> }) {
  const [d, setD] = useState({ clase: "producto", nombre: "", producto_id: "", masa_id: "", extra_id: "", tamano_id: "", modalidad: "para_llevar" });
  const sel = (k: keyof typeof d, op: { id: string; nombre: string }[]) => (id: string) => <select id={id} className="entrada" value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })}><option value="">Selecciona</option>{op.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>;
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Nueva receta">
      <div className="flex flex-col gap-3">
        <Campo etiqueta="Qué produce">{(id) => <select id={id} className="entrada" value={d.clase} onChange={(e) => setD({ ...d, clase: e.target.value })}>{CLASES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>
        <Campo etiqueta="Nombre">{(id) => <input id={id} className="entrada" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />}</Campo>
        {d.clase === "producto" && <Campo etiqueta="Producto">{sel("producto_id", datos.productos)}</Campo>}
        {d.clase === "masa" && <Campo etiqueta="Masa">{sel("masa_id", datos.masas)}</Campo>}
        {d.clase === "extra" && <Campo etiqueta="Extra">{sel("extra_id", datos.extras)}</Campo>}
        {["masa", "extra", "empaque", "producto"].includes(d.clase) && <Campo etiqueta={d.clase === "producto" ? "Tamaño (vacío = todos)" : "Tamaño"}>{sel("tamano_id", datos.tamanos)}</Campo>}
        {d.clase === "empaque" && <Campo etiqueta="Modalidad">{(id) => <select id={id} className="entrada" value={d.modalidad} onChange={(e) => setD({ ...d, modalidad: e.target.value })}>{Object.entries(MODALIDAD).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Campo>}
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" onClick={async () => { const r = await api<{ id: string }>("/api/recetas", { accion: "crear_receta", clase: d.clase, nombre: d.nombre, producto_id: d.producto_id || null, masa_id: d.masa_id || null, extra_id: d.extra_id || null, tamano_id: d.tamano_id || null, modalidad: d.clase === "empaque" ? d.modalidad : null }); await alCrear(r.id); }}>Crear y definir fórmula</Boton></div>
    </Dialogo>
  );
}

function Simulador({ datos, alCerrar }: { datos: Datos; alCerrar: () => void }) {
  const [p, setP] = useState(datos.productos[0]?.id ?? ""), [t, setT] = useState(datos.tamanos[1]?.id ?? ""), [m, setM] = useState(datos.masas[0]?.id ?? ""), [mod, setMod] = useState("para_llevar");
  const [r, setR] = useState<{ faltantes: string[]; costo_centavos: number | null; consumo: { nombre: string; unidad: string; cantidad: number }[] } | null>(null);
  const orden = useMemo(() => [...(r?.consumo ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre)), [r]);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Consumo y costo de una unidad" ancho="max-w-2xl">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Producto">{(id) => <select id={id} className="entrada" value={p} onChange={(e) => setP(e.target.value)}>{datos.productos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
        <Campo etiqueta="Tamaño">{(id) => <select id={id} className="entrada" value={t} onChange={(e) => setT(e.target.value)}><option value="">Sin tamaño</option>{datos.tamanos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
        <Campo etiqueta="Masa">{(id) => <select id={id} className="entrada" value={m} onChange={(e) => setM(e.target.value)}><option value="">Sin masa</option>{datos.masas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
        <Campo etiqueta="Modalidad (define el empaque)">{(id) => <select id={id} className="entrada" value={mod} onChange={(e) => setMod(e.target.value)}>{Object.entries(MODALIDAD).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select>}</Campo>
      </div>
      <Boton variante="primario" className="mt-3" onClick={async () => setR(await api("/api/recetas", { accion: "simular", producto_id: p, tamano_id: t || null, masa_id: m || null, modalidad: mod }))}>Calcular</Boton>
      {r && <div className="mt-4">
        {r.faltantes.length > 0 ? <Nota tono="pomodoro">Falta fórmula aprobada para: {r.faltantes.join(", ")}. Sin ella no se puede vender esta combinación.</Nota> : <>
          <ul className="columns-1 sm:columns-2 gap-6 text-[14px]">{orden.map((c) => <li key={c.nombre} className="flex justify-between gap-3"><span>{c.nombre}</span><span className="num">{cantidad(c.cantidad, c.unidad)}</span></li>)}</ul>
          <p className="mt-3 font-semibold">Costo de insumos y empaque: <span className="num">{r.costo_centavos == null ? "pendiente (hay insumos sin costo)" : usd(r.costo_centavos)}</span></p></>}
      </div>}
    </Dialogo>
  );
}
