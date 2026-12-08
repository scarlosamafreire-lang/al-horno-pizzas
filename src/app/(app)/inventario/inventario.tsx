"use client";
// Inventario por insumos con lotes, caducidades (FEFO), kardex de solo inserción y mermas trazables.
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { cantidad, fecha, fechaHora, usd } from "@/lib/etiquetas";
import { aCentavosBase, costoLegible } from "@/lib/unidades";
import { Boton, Campo, Cargando, Dialogo, Encabezado, ErrorCarga, Insignia, Nota, Panel, Pestanas, Vacio } from "@/components/ui";
import { usePuede } from "@/components/marco";

type Insumo = { id: string; codigo: string; nombre: string; unidad: string; tipo: string; stock_minimo: string; existencia: string; reservado: string; libre: string; costo_promedio: string | null; proxima_caducidad: string | null; lotes_activos: number; activo: boolean };
type Datos = { insumos: Insumo[]; lotes: { id: string; insumo: string; unidad: string; codigo: string; disponible: string; cantidad_inicial: string; costo_unitario: string; caduca_en: string | null; recibido_en: string }[];
  mermas: { id: string; en: string; insumo: string; unidad: string; cantidad: string; costo_centavos: string | null; origen: string; motivo: string; usuario: string | null; pedido: number | null }[];
  kardex: { id: string; en: string; insumo: string; unidad: string; tipo: string; cantidad: string; existencia_despues: string; lote: string | null; pedido: number | null; motivo: string }[] };
const hoy = () => new Date().toISOString().slice(0, 10);
const TIPO_K: Record<string, string> = { compra: "Compra", consumo: "Consumo", merma: "Merma", ajuste_entrada: "Ajuste +", ajuste_salida: "Ajuste −", recuperacion: "Recuperación", inicial: "Inicial" };

export function Inventario() {
  const [insumoK, setInsumoK] = useState("");
  const { datos, error, recargar } = useDatos<Datos>(`/api/inventario${insumoK ? `?insumo=${insumoK}` : ""}`, { vivo: true });
  const [vista, setVista] = useState<"existencias" | "lotes" | "kardex" | "mermas">("existencias");
  const [forma, setForma] = useState<null | { tipo: "merma" | "ajuste" | "insumo"; insumo?: Insumo }>(null);
  const puede = usePuede();
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const bajos = datos.insumos.filter((i) => i.activo && Number(i.libre) < Number(i.stock_minimo)).length;
  const vencidos = datos.lotes.filter((l) => l.caduca_en && l.caduca_en.slice(0, 10) < hoy()).length;
  return (
    <div>
      <Encabezado titulo="Inventario" descripcion="Existencias por insumo. “Libre” descuenta lo reservado para pedidos que esperan pago o confirmación." acciones={<>
        {puede("inventario.mermas") && <Boton onClick={() => setForma({ tipo: "merma" })}>Registrar merma</Boton>}
        {puede("inventario.ajustar") && <><Boton onClick={() => setForma({ tipo: "ajuste" })}>Ajuste por conteo</Boton><Boton variante="primario" onClick={() => setForma({ tipo: "insumo" })}>Nuevo insumo</Boton></>}</>} />
      {(bajos > 0 || vencidos > 0) && <div className="mb-4"><Nota tono="brasa">{bajos > 0 && `${bajos} insumos bajo el mínimo. `}{vencidos > 0 && `${vencidos} lotes vencidos con existencia: no se usan en producción; regístralos como merma.`}</Nota></div>}
      <Pestanas etiqueta="Vista" valor={vista} alCambiar={setVista} opciones={[{ valor: "existencias", texto: "Existencias" }, { valor: "lotes", texto: "Lotes y caducidad", cuenta: datos.lotes.length }, { valor: "kardex", texto: "Kardex" }, { valor: "mermas", texto: "Mermas" }]} />
      {vista === "existencias" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
        <thead><tr><th>Insumo</th><th className="der">Existencia</th><th className="der">Reservado</th><th className="der">Libre</th><th className="der">Mínimo</th><th className="der">Costo promedio</th><th>Caduca</th><th></th></tr></thead>
        <tbody>{datos.insumos.map((i) => { const bajo = Number(i.libre) < Number(i.stock_minimo); return (
          <tr key={i.id} className={!i.activo ? "opacity-50" : ""}><td><span className="font-semibold">{i.nombre}</span><span className="block text-[12px] text-oregano">{i.codigo} · {i.tipo}</span></td>
            <td className="der">{cantidad(i.existencia, i.unidad)}</td><td className="der">{Number(i.reservado) ? cantidad(i.reservado, i.unidad) : "—"}</td>
            <td className={`der font-semibold ${bajo ? "text-pomodoro" : ""}`}>{cantidad(i.libre, i.unidad)}{bajo && <span className="sr-only"> (bajo el mínimo)</span>}</td><td className="der">{cantidad(i.stock_minimo, i.unidad)}</td>
            <td className="der">{costoLegible(i.costo_promedio, i.unidad)}</td>
            <td className="num whitespace-nowrap">{i.proxima_caducidad ? <span className={i.proxima_caducidad.slice(0, 10) < hoy() ? "text-pomodoro font-semibold" : ""}>{fecha(i.proxima_caducidad.slice(0, 10) + "T12:00:00")}</span> : "—"}</td>
            <td><div className="flex gap-1 justify-end"><Boton variante="fantasma" onClick={() => { setInsumoK(i.id); setVista("kardex"); }}>Kardex</Boton>{puede("inventario.ajustar") && <Boton variante="fantasma" onClick={() => setForma({ tipo: "insumo", insumo: i })}>Editar</Boton>}</div></td></tr>); })}</tbody></table></div></Panel>}
      {vista === "lotes" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
        <thead><tr><th>Insumo</th><th>Lote</th><th className="der">Disponible</th><th className="der">Costo</th><th>Recibido</th><th>Caduca</th></tr></thead>
        <tbody>{datos.lotes.map((l) => { const venc = l.caduca_en && l.caduca_en.slice(0, 10) < hoy(); return (
          <tr key={l.id}><td>{l.insumo}</td><td className="num text-[13px]">{l.codigo}</td><td className="der">{cantidad(l.disponible, l.unidad)} <span className="text-oregano">de {Number(l.cantidad_inicial).toLocaleString("es-EC")}</span></td>
            <td className="der">{costoLegible(l.costo_unitario, l.unidad)}</td><td className="num">{fecha(l.recibido_en)}</td>
            <td>{l.caduca_en ? <>{fecha(l.caduca_en.slice(0, 10) + "T12:00:00")} {venc && <Insignia tono="pomodoro">Vencido</Insignia>}</> : "—"}</td></tr>); })}</tbody></table></div>
        <p className="text-[13px] text-oregano px-4 pb-3">Producción consume primero el lote que vence antes (FEFO). Los lotes vencidos no se usan.</p></Panel>}
      {vista === "kardex" && <div>
        <div className="mb-3 max-w-sm"><Campo etiqueta="Insumo">{(id) => <select id={id} className="entrada" value={insumoK} onChange={(e) => setInsumoK(e.target.value)}><option value="">Todos (últimos 200 movimientos)</option>{datos.insumos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}</select>}</Campo></div>
        <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Fecha</th><th>Insumo</th><th>Movimiento</th><th className="der">Cantidad</th><th className="der">Saldo</th><th>Referencia</th></tr></thead>
          <tbody>{datos.kardex.map((k) => <tr key={k.id}><td className="num whitespace-nowrap">{fechaHora(k.en)}</td><td>{k.insumo}</td><td>{TIPO_K[k.tipo]}</td>
            <td className={`der ${Number(k.cantidad) < 0 ? "text-pomodoro" : "text-albahaca"}`}>{Number(k.cantidad) > 0 ? "+" : ""}{cantidad(k.cantidad, k.unidad)}</td><td className="der">{cantidad(k.existencia_despues, k.unidad)}</td>
            <td className="text-[13px]">{k.pedido ? `Pedido #${k.pedido}` : ""}{k.lote ? ` · lote ${k.lote}` : ""} {k.motivo}</td></tr>)}</tbody></table></div>
          {!datos.kardex.length && <Vacio titulo="Sin movimientos" />}</Panel></div>}
      {vista === "mermas" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Fecha</th><th>Insumo</th><th className="der">Cantidad</th><th className="der">Costo</th><th>Origen</th><th>Motivo</th><th>Registró</th></tr></thead>
        <tbody>{datos.mermas.map((m) => <tr key={m.id}><td className="num whitespace-nowrap">{fechaHora(m.en)}</td><td>{m.insumo}</td><td className="der">{cantidad(m.cantidad, m.unidad)}</td><td className="der">{m.costo_centavos == null ? "—" : usd(Math.round(Number(m.costo_centavos)))}</td>
          <td>{m.origen === "cancelacion" ? `Cancelación #${m.pedido}` : m.origen === "vencimiento" ? "Vencimiento" : "Operativa"}</td><td>{m.motivo}</td><td>{m.usuario ?? "Sistema"}</td></tr>)}</tbody></table></div>
        {!datos.mermas.length && <Vacio titulo="Sin mermas registradas" />}</Panel>}
      {forma?.tipo === "merma" && <FormaMovimiento tipo="merma" insumos={datos.insumos} alCerrar={() => setForma(null)} alListo={async () => { setForma(null); await recargar(); }} />}
      {forma?.tipo === "ajuste" && <FormaMovimiento tipo="ajuste" insumos={datos.insumos} alCerrar={() => setForma(null)} alListo={async () => { setForma(null); await recargar(); }} />}
      {forma?.tipo === "insumo" && <FormaInsumo insumo={forma.insumo} alCerrar={() => setForma(null)} alListo={async () => { setForma(null); await recargar(); }} />}
    </div>
  );
}

function FormaMovimiento({ tipo, insumos, alCerrar, alListo }: { tipo: "merma" | "ajuste"; insumos: Insumo[]; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [insumo, setInsumo] = useState(""), [cant, setCant] = useState(""), [motivo, setMotivo] = useState(""), [origen, setOrigen] = useState("operativa"), [sentido, setSentido] = useState("salida"), [costo, setCosto] = useState(""), [caduca, setCaduca] = useState("");
  const i = insumos.find((x) => x.id === insumo);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={tipo === "merma" ? "Registrar merma" : "Ajuste por conteo físico"}>
      <div className="flex flex-col gap-3">
        <Campo etiqueta="Insumo">{(id) => <select id={id} className="entrada" value={insumo} onChange={(e) => setInsumo(e.target.value)}><option value="">Selecciona</option>{insumos.filter((x) => x.activo).map((x) => <option key={x.id} value={x.id}>{x.nombre} · libre {cantidad(x.libre, x.unidad)}</option>)}</select>}</Campo>
        {tipo === "ajuste" && <Campo etiqueta="Sentido">{(id) => <select id={id} className="entrada" value={sentido} onChange={(e) => setSentido(e.target.value)}><option value="salida">Falta (el conteo dio menos)</option><option value="entrada">Sobra (el conteo dio más)</option></select>}</Campo>}
        <Campo etiqueta={`Cantidad${i ? ` (${i.unidad})` : ""}`}>{(id) => <input id={id} inputMode="decimal" className="entrada num" value={cant} onChange={(e) => setCant(e.target.value.replace(",", "."))} />}</Campo>
        {tipo === "merma" && <Campo etiqueta="Origen">{(id) => <select id={id} className="entrada" value={origen} onChange={(e) => setOrigen(e.target.value)}><option value="operativa">Operativa (se quemó, cayó, se dañó)</option><option value="vencimiento">Vencimiento</option></select>}</Campo>}
        {tipo === "ajuste" && sentido === "entrada" && <><Campo etiqueta={`Costo (USD por ${i?.unidad === "und" ? "unidad" : i?.unidad === "ml" ? "litro" : "kg"})`} ayuda="Vacío = costo promedio actual.">{(id) => <input id={id} inputMode="decimal" className="entrada num" value={costo} onChange={(e) => setCosto(e.target.value.replace(",", "."))} />}</Campo>
          <Campo etiqueta="Caducidad">{(id) => <input id={id} type="date" className="entrada" value={caduca} onChange={(e) => setCaduca(e.target.value)} />}</Campo></>}
        <Campo etiqueta="Motivo">{(id) => <input id={id} className="entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />}</Campo>
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" exito={tipo === "merma" ? "Merma registrada." : "Ajuste registrado."} disabled={!insumo || !Number(cant)} onClick={async () => {
          await api("/api/inventario", tipo === "merma" ? { accion: "merma", insumo_id: insumo, cantidad: Number(cant), motivo, origen } : { accion: "ajuste", insumo_id: insumo, cantidad: Number(cant), sentido, motivo, costo_unitario: costo ? aCentavosBase(Number(costo), i!.unidad) : undefined, caduca_en: caduca || null });
          await alListo(); }}>{tipo === "merma" ? "Registrar merma" : "Registrar ajuste"}</Boton></div>
    </Dialogo>
  );
}

function FormaInsumo({ insumo, alCerrar, alListo }: { insumo?: Insumo; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ codigo: insumo?.codigo ?? "", nombre: insumo?.nombre ?? "", unidad: insumo?.unidad ?? "g", tipo: insumo?.tipo ?? "ingrediente", stock_minimo: insumo?.stock_minimo ?? "0", activo: insumo?.activo ?? true });
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={insumo ? `Editar ${insumo.nombre}` : "Nuevo insumo"}>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Código">{(id) => <input id={id} className="entrada uppercase" value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value })} />}</Campo>
        <Campo etiqueta="Nombre">{(id) => <input id={id} className="entrada" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />}</Campo>
        <Campo etiqueta="Unidad base" ayuda={insumo ? "No se cambia: afectaría las recetas." : undefined}>{(id) => <select id={id} disabled={Boolean(insumo)} className="entrada" value={d.unidad} onChange={(e) => setD({ ...d, unidad: e.target.value })}><option value="g">Gramos</option><option value="ml">Mililitros</option><option value="und">Unidades</option></select>}</Campo>
        <Campo etiqueta="Tipo">{(id) => <select id={id} disabled={Boolean(insumo)} className="entrada" value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}><option value="ingrediente">Ingrediente</option><option value="empaque">Empaque</option><option value="bebida">Bebida</option></select>}</Campo>
        <Campo etiqueta="Stock mínimo">{(id) => <input id={id} inputMode="decimal" className="entrada num" value={d.stock_minimo} onChange={(e) => setD({ ...d, stock_minimo: e.target.value })} />}</Campo>
        {insumo && <label className="flex items-center gap-2 self-end min-h-11"><input type="checkbox" className="size-5" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} />Activo</label>}
      </div>
      <p className="text-[13px] text-oregano mt-3">Las existencias entran por compras o ajustes, nunca editando este formulario.</p>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Insumo guardado." onClick={async () => { await api("/api/inventario", { accion: "insumo", id: insumo?.id, ...d, stock_minimo: Number(d.stock_minimo) }); await alListo(); }}>Guardar insumo</Boton></div>
    </Dialogo>
  );
}
