"use client";
// Finanzas: resultado del período, rentabilidad por pizza y por canal, gastos, cierres de caja, liquidaciones de
// plataformas y conciliación bancaria. Informativo: no reemplaza la contabilidad formal.
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { CANAL, fecha, cuenta, hoyEc, menos, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, EntradaDolares, ErrorCarga, Insignia, Nota, Panel, Pestanas, Vacio } from "@/components/ui";
import { usePuede } from "@/components/marco";


type Datos = {
  rango: { desde: string; hasta: string };
  resumen: { ventas_centavos: number; pedidos: number; mermas_centavos: number; gastos_centavos: number; margen_contribucion_centavos: number | null; resultado_operativo_centavos: number | null; gastos: { categoria: string; total_centavos: number }[]; nota: string;
    venta_realizada: { base_neta_centavos: number; iva_centavos: number }; devoluciones_base_centavos: number; costo: { real_centavos: number; pedidos_sin_costo: number };
    comisiones: { reales_centavos: number; estimadas_centavos: number; pedidos_sin_comision: number }; resultado: { estado: string; faltantes: string[] } };
  productos: { producto: string; tamano: string | null; unidades: number; ventas_centavos: number; costo_centavos: number | null; margen_centavos: number | null; margen_pct: number | null }[];
  canales: { canal: string; pedidos: number; ventas_centavos: number; costo_centavos: number; comision_pct: number | null; comision_centavos: number | null; comision_pendiente: boolean; margen_centavos: number | null }[];
  gastos: { id: string; fecha: string; categoria: string; descripcion: string; monto_centavos: string; metodo: string; proveedor: string | null; usuario: string }[];
  liquidaciones: { id: string; canal: string; periodo_desde: string; periodo_hasta: string; venta_bruta_centavos: string; comision_centavos: string; retenciones_centavos: string; otros_cargos_centavos: string; neto_esperado_centavos: string; neto_recibido_centavos: string | null; estado: string; pedidos: number }[];
  conciliacion: { pagos_sin_extracto: { id: string; banco: string; referencia_bancaria: string; fecha_abono: string; monto_centavos: string; numero: number }[]; movimientos_sin_conciliar: { id: string; banco: string; fecha: string; referencia: string; descripcion: string; monto_centavos: string }[] };
  turnos: { numero: number; abierto_en: string; cerrado_en: string | null; estado: string; efectivo_esperado_centavos: string | null; efectivo_contado_centavos: string | null; diferencia_centavos: string | null; observaciones: string; abrio: string; cerro: string | null }[];
};
const CATEGORIAS = ["insumos", "arriendo", "servicios", "sueldos", "mantenimiento", "marketing", "comisiones", "impuestos", "otros"];
const primerDia = () => `${hoyEc().slice(0, 8)}01`;

export function Finanzas() {
  const [desde, setDesde] = useState(primerDia()), [hasta, setHasta] = useState(hoyEc());
  const { datos, error, recargar } = useDatos<Datos>(`/api/finanzas?desde=${desde}&hasta=${hasta}`);
  const [vista, setVista] = useState<"resultado" | "productos" | "canales" | "gastos" | "liquidaciones" | "banco" | "cierres">("resultado");
  const [forma, setForma] = useState<null | "gasto" | "liquidacion" | "extracto" | { pago: Datos["liquidaciones"][number] }>(null);
  const puede = usePuede();
  const gestiona = puede("finanzas.gestionar");
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const r = datos.resumen;
  const listo = async () => { setForma(null); await recargar(); };
  return (
    <div>
      <Encabezado titulo="Finanzas" descripcion="Cifras de demostración. Ventas con IVA incluido; el resultado es informativo y no reemplaza la contabilidad."
        acciones={<div className="flex flex-wrap items-end gap-2">
          <Campo etiqueta="Desde">{(id) => <input id={id} type="date" className="entrada min-h-10 py-1" value={desde} onChange={(e) => setDesde(e.target.value)} />}</Campo>
          <Campo etiqueta="Hasta">{(id) => <input id={id} type="date" className="entrada min-h-10 py-1" value={hasta} onChange={(e) => setHasta(e.target.value)} />}</Campo>
          {gestiona && <Boton variante="primario" onClick={() => setForma("gasto")}>Registrar gasto</Boton>}</div>} />
      <Pestanas etiqueta="Sección" valor={vista} alCambiar={setVista} opciones={[{ valor: "resultado", texto: "Resultado" }, { valor: "productos", texto: "Por pizza" }, { valor: "canales", texto: "Por canal" }, { valor: "gastos", texto: "Gastos" }, { valor: "liquidaciones", texto: "Liquidaciones" }, { valor: "banco", texto: "Conciliación" }, { valor: "cierres", texto: "Cierres de caja" }]} />
      {vista === "resultado" && <div className="grid lg:grid-cols-2 gap-5">
        <Panel titulo="Estado de resultados del período">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 num">
            <dt>Ventas realizadas con IVA ({cuenta(Number(r.pedidos), "pedido finalizado", "pedidos finalizados")})</dt><dd className="text-right">{usd(r.ventas_centavos)}</dd>
            <dt className="text-oregano">IVA incluido en ventas</dt><dd className="text-right text-oregano">{usd(r.venta_realizada.iva_centavos)}</dd>
            <dt>Ventas, base neta de IVA</dt><dd className="text-right">{usd(r.venta_realizada.base_neta_centavos)}</dd>
            {r.devoluciones_base_centavos > 0 && <><dt>Devoluciones (base)</dt><dd className="text-right">{menos(r.devoluciones_base_centavos)}</dd></>}
            <dt>Costo de producción real{r.costo.pedidos_sin_costo > 0 && <span className="text-tomate-2"> (faltan {r.costo.pedidos_sin_costo})</span>}</dt><dd className="text-right">{menos(r.costo.real_centavos)}</dd>
            <dt>Comisiones reales</dt><dd className="text-right">{menos(r.comisiones.reales_centavos)}</dd>
            {r.comisiones.estimadas_centavos > 0 && <><dt>Comisiones estimadas por contrato <span className="text-ambar">(estimado)</span></dt><dd className="text-right">{menos(r.comisiones.estimadas_centavos)}</dd></>}
            <dt className="font-semibold">Margen de contribución</dt><dd className="text-right font-semibold">{r.margen_contribucion_centavos == null ? "Incompleto" : usd(r.margen_contribucion_centavos)}</dd>
            <dt>Mermas</dt><dd className="text-right">{menos(r.mermas_centavos)}</dd>
            <dt>Gastos</dt><dd className="text-right">{menos(r.gastos_centavos)}</dd>
            <dt className="font-semibold border-t border-linea pt-1">Resultado operativo</dt><dd className="text-right border-t border-linea pt-1 cifra text-[1.8rem]">{r.resultado_operativo_centavos == null ? "Incompleto" : usd(r.resultado_operativo_centavos)}</dd>
          </dl>
          {r.resultado.faltantes.length > 0 && <div className="mt-3"><Nota tono="ambar"><strong>Resultado incompleto. Falta:</strong><ul className="list-disc pl-5 mt-1">{r.resultado.faltantes.map((x) => <li key={x}>{x}</li>)}</ul></Nota></div>}
          {r.resultado.estado === "estimado" && <div className="mt-3"><Nota tono="ambar">Resultado estimado: incluye comisiones calculadas por contrato, pendientes de liquidación real.</Nota></div>}
          <div className="mt-3"><Nota tono="neutro">{r.nota}</Nota></div>
        </Panel>
        <Panel titulo="Gastos por categoría">
          {r.gastos.length ? <ul className="flex flex-col gap-2">{r.gastos.map((g) => <li key={g.categoria}><div className="flex justify-between text-[14px] capitalize"><span>{g.categoria}</span><span className="num">{usd(g.total_centavos)}</span></div>
            <div className="h-2 rounded-full bg-harina-2 mt-1"><div className="h-full rounded-full bg-carbon" style={{ width: `${(g.total_centavos / Math.max(1, r.gastos_centavos)) * 100}%` }} /></div></li>)}</ul> : <p className="text-oregano">Sin gastos en el período.</p>}
        </Panel>
      </div>}
      {vista === "productos" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Producto</th><th className="der">Unidades</th><th className="der">Ventas</th><th className="der">Costo real</th><th className="der">Margen</th><th className="der">%</th></tr></thead>
        <tbody>{datos.productos.map((p, i) => <tr key={i}><td>{p.producto}{p.tamano ? ` ${p.tamano.toLowerCase()}` : ""}</td><td className="der">{p.unidades}</td><td className="der">{usd(p.ventas_centavos)}</td><td className="der">{p.costo_centavos == null ? "Pendiente" : usd(p.costo_centavos)}</td><td className="der">{p.margen_centavos == null ? "—" : usd(p.margen_centavos)}</td><td className="der">{p.margen_pct == null ? "—" : `${p.margen_pct} %`}</td></tr>)}</tbody></table></div>
        {!datos.productos.length && <Vacio titulo="Sin ventas en el período" />}<p className="text-[13px] text-oregano px-4 pb-3">Costo = insumos y empaque realmente descontados al emitir cada comanda.</p></Panel>}
      {vista === "canales" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Canal</th><th className="der">Pedidos</th><th className="der">Ventas</th><th className="der">Costo</th><th className="der">Comisión</th><th className="der">Margen</th></tr></thead>
        <tbody>{datos.canales.map((c) => <tr key={c.canal}><td>{CANAL[c.canal]}</td><td className="der">{c.pedidos}</td><td className="der">{usd(c.ventas_centavos)}</td><td className="der">{usd(c.costo_centavos)}</td>
          <td className="der">{c.comision_pendiente ? <Insignia tono="ambar">Sin contrato</Insignia> : c.comision_centavos == null ? "—" : `${usd(c.comision_centavos)}${c.comision_pct != null ? ` (${c.comision_pct} %)` : ""}`}</td><td className="der">{c.margen_centavos == null ? "Pendiente" : usd(c.margen_centavos)}</td></tr>)}</tbody></table></div>
        <p className="text-[13px] text-oregano px-4 pb-3">Las comisiones de PedidosYa y Uber Eats se calculan solo cuando se carga el porcentaje del contrato; la cifra exacta sale de cada liquidación.</p></Panel>}
      {vista === "gastos" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Fecha</th><th>Categoría</th><th>Descripción</th><th>Método</th><th>Registró</th><th className="der">Monto</th></tr></thead>
        <tbody>{datos.gastos.map((g) => <tr key={g.id}><td className="num">{fecha(g.fecha.slice(0, 10) + "T12:00:00")}</td><td className="capitalize">{g.categoria}</td><td>{g.descripcion}{g.proveedor ? ` · ${g.proveedor}` : ""}</td><td className="capitalize">{g.metodo}</td><td>{g.usuario}</td><td className="der">{usd(g.monto_centavos)}</td></tr>)}</tbody></table></div>
        {!datos.gastos.length && <Vacio titulo="Sin gastos en el período" />}</Panel>}
      {vista === "liquidaciones" && <div>
        {gestiona && <div className="mb-3"><Boton variante="primario" onClick={() => setForma("liquidacion")}>Registrar liquidación de plataforma</Boton></div>}
        <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Plataforma</th><th>Período</th><th className="der">Pedidos</th><th className="der">Venta bruta</th><th className="der">Comisión y cargos</th><th className="der">Neto esperado</th><th className="der">Recibido</th><th></th></tr></thead>
          <tbody>{datos.liquidaciones.map((l) => { const dif = l.neto_recibido_centavos == null ? null : Number(l.neto_recibido_centavos) - Number(l.neto_esperado_centavos); return (
            <tr key={l.id}><td>{CANAL[l.canal]}</td><td className="num whitespace-nowrap">{fecha(l.periodo_desde.slice(0, 10) + "T12:00:00")} – {fecha(l.periodo_hasta.slice(0, 10) + "T12:00:00")}</td><td className="der">{l.pedidos}</td><td className="der">{usd(l.venta_bruta_centavos)}</td>
              <td className="der">{menos(Number(l.comision_centavos) + Number(l.retenciones_centavos) + Number(l.otros_cargos_centavos))}</td><td className="der">{usd(l.neto_esperado_centavos)}</td>
              <td className="der">{l.neto_recibido_centavos == null ? "—" : usd(l.neto_recibido_centavos)}{dif ? <span className="block text-pomodoro text-[13px]">Diferencia {usd(dif)}</span> : null}</td>
              <td>{l.estado === "pendiente" && gestiona ? <Boton onClick={() => setForma({ pago: l })}>Registrar pago</Boton> : <Insignia tono={l.estado === "recibida" ? "albahaca" : "pomodoro"}>{l.estado === "recibida" ? "Cuadra" : "Con diferencia"}</Insignia>}</td></tr>); })}</tbody></table></div>
          {!datos.liquidaciones.length && <Vacio titulo="Sin liquidaciones" texto="Cuando la plataforma pague, registra su reporte: el sistema agrupa los pedidos finalizados y calcula el neto esperado." />}</Panel></div>}
      {vista === "banco" && <div>
        {gestiona && <div className="mb-3"><Boton variante="primario" onClick={() => setForma("extracto")}>Importar extracto bancario</Boton></div>}
        <div className="grid lg:grid-cols-2 gap-5">
          <Panel titulo="Transferencias confirmadas sin ver en el extracto">
            {datos.conciliacion.pagos_sin_extracto.length ? <ul className="text-[14px] flex flex-col gap-1">{datos.conciliacion.pagos_sin_extracto.map((p) => <li key={p.id} className="flex justify-between gap-2"><span>#{p.numero} · {p.banco} <span className="num">{p.referencia_bancaria}</span></span><span className="num">{usd(p.monto_centavos)}</span></li>)}</ul> : <p className="text-oregano">Todas las transferencias aparecen en los extractos importados.</p>}
          </Panel>
          <Panel titulo="Movimientos del banco sin conciliar">
            {datos.conciliacion.movimientos_sin_conciliar.length ? <ul className="text-[14px] flex flex-col gap-1">{datos.conciliacion.movimientos_sin_conciliar.map((m) => <li key={m.id} className="flex justify-between gap-2"><span>{m.banco} · <span className="num">{m.referencia}</span> · {m.descripcion}</span><span className="num">{usd(m.monto_centavos)}</span></li>)}</ul> : <p className="text-oregano">Sin movimientos pendientes.</p>}
          </Panel>
        </div></div>}
      {vista === "cierres" && <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Turno</th><th>Apertura</th><th>Cierre</th><th className="der">Esperado</th><th className="der">Contado</th><th className="der">Diferencia</th><th>Observaciones</th></tr></thead>
        <tbody>{datos.turnos.map((t) => <tr key={t.numero}><td className="num">{t.numero}</td><td>{fecha(t.abierto_en)} · {t.abrio}</td><td>{t.cerrado_en ? `${fecha(t.cerrado_en)} · ${t.cerro}` : "Abierto"}</td><td className="der">{usd(t.efectivo_esperado_centavos)}</td><td className="der">{usd(t.efectivo_contado_centavos)}</td>
          <td className={`der ${Number(t.diferencia_centavos) ? "text-pomodoro font-semibold" : ""}`}>{usd(t.diferencia_centavos)}</td><td className="text-[13px]">{t.observaciones}</td></tr>)}</tbody></table></div></Panel>}
      {forma === "gasto" && <FormaGasto alCerrar={() => setForma(null)} alListo={listo} />}
      {forma === "liquidacion" && <FormaLiquidacion alCerrar={() => setForma(null)} alListo={listo} />}
      {forma === "extracto" && <FormaExtracto alCerrar={() => setForma(null)} alListo={listo} />}
      {forma && typeof forma === "object" && <FormaPagoLiq l={forma.pago} alCerrar={() => setForma(null)} alListo={listo} />}
    </div>
  );
}

function Pie({ alCerrar, alEnviar, texto }: { alCerrar: () => void; alEnviar: () => Promise<unknown>; texto: string }) {
  return <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" onClick={alEnviar}>{texto}</Boton></div>;
}

function FormaGasto({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ fecha: hoyEc(), categoria: "servicios", descripcion: "", metodo: "transferencia", documento: "", desde_caja: false });
  const [monto, setMonto] = useState<number | null>(null);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Registrar gasto">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha">{(id) => <input id={id} type="date" className="entrada" value={d.fecha} onChange={(e) => setD({ ...d, fecha: e.target.value })} />}</Campo>
        <Campo etiqueta="Monto (USD)">{(id) => <EntradaDolares id={id} centavos={monto} alCambiar={setMonto} />}</Campo>
        <Campo etiqueta="Categoría">{(id) => <select id={id} className="entrada capitalize" value={d.categoria} onChange={(e) => setD({ ...d, categoria: e.target.value })}>{CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}</select>}</Campo>
        <Campo etiqueta="Método">{(id) => <select id={id} className="entrada" value={d.metodo} onChange={(e) => setD({ ...d, metodo: e.target.value })}><option value="transferencia">Transferencia</option><option value="efectivo">Efectivo</option><option value="tarjeta">Tarjeta</option></select>}</Campo>
        <Campo etiqueta="Descripción" className="col-span-2">{(id) => <input id={id} className="entrada" value={d.descripcion} onChange={(e) => setD({ ...d, descripcion: e.target.value })} />}</Campo>
        <Campo etiqueta="N.º de comprobante del proveedor">{(id) => <input id={id} className="entrada" value={d.documento} onChange={(e) => setD({ ...d, documento: e.target.value })} />}</Campo>
        {d.metodo === "efectivo" && <label className="flex items-center gap-2 self-end min-h-11"><input type="checkbox" className="size-5" checked={d.desde_caja} onChange={(e) => setD({ ...d, desde_caja: e.target.checked })} />Salió de la caja del turno</label>}
      </div>
      <Pie alCerrar={alCerrar} texto="Registrar gasto" alEnviar={async () => { await api("/api/finanzas", { accion: "gasto", ...d, monto_centavos: monto }); await alListo(); }} />
    </Dialogo>
  );
}

function FormaLiquidacion({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => Promise<void> }) {
  const [canal, setCanal] = useState("pedidosya"), [desde, setDesde] = useState(primerDia()), [hasta, setHasta] = useState(hoyEc());
  const [comision, setComision] = useState<number | null>(null), [ret, setRet] = useState<number | null>(0), [otros, setOtros] = useState<number | null>(0);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Liquidación de plataforma">
      <Nota>Copia las cifras del reporte oficial de la plataforma. El sistema agrupa los pedidos finalizados del período que aún no estén liquidados.</Nota>
      <div className="grid grid-cols-2 gap-3 mt-3">
        <Campo etiqueta="Plataforma" className="col-span-2">{(id) => <select id={id} className="entrada" value={canal} onChange={(e) => setCanal(e.target.value)}><option value="pedidosya">PedidosYa</option><option value="ubereats">Uber Eats</option></select>}</Campo>
        <Campo etiqueta="Desde">{(id) => <input id={id} type="date" className="entrada" value={desde} onChange={(e) => setDesde(e.target.value)} />}</Campo>
        <Campo etiqueta="Hasta">{(id) => <input id={id} type="date" className="entrada" value={hasta} onChange={(e) => setHasta(e.target.value)} />}</Campo>
        <Campo etiqueta="Comisión (USD)">{(id) => <EntradaDolares id={id} centavos={comision} alCambiar={setComision} />}</Campo>
        <Campo etiqueta="Retenciones (USD)">{(id) => <EntradaDolares id={id} centavos={ret} alCambiar={setRet} />}</Campo>
        <Campo etiqueta="Otros cargos (USD)">{(id) => <EntradaDolares id={id} centavos={otros} alCambiar={setOtros} />}</Campo>
      </div>
      <Pie alCerrar={alCerrar} texto="Registrar liquidación" alEnviar={async () => { await api("/api/finanzas", { accion: "liquidacion", canal, desde, hasta, comision_centavos: comision, retenciones_centavos: ret ?? 0, otros_cargos_centavos: otros ?? 0 }); await alListo(); }} />
    </Dialogo>
  );
}

function FormaPagoLiq({ l, alCerrar, alListo }: { l: Datos["liquidaciones"][number]; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [monto, setMonto] = useState<number | null>(null), [fechaR, setFecha] = useState(hoyEc()), [ref, setRef] = useState("");
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={`Pago de ${CANAL[l.canal]}`}>
      <p className="mb-3">Neto esperado: <strong className="num">{usd(l.neto_esperado_centavos)}</strong></p>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Monto acreditado (USD)">{(id) => <EntradaDolares id={id} centavos={monto} alCambiar={setMonto} />}</Campo>
        <Campo etiqueta="Fecha">{(id) => <input id={id} type="date" className="entrada" value={fechaR} onChange={(e) => setFecha(e.target.value)} />}</Campo>
        <Campo etiqueta="Referencia bancaria" className="col-span-2">{(id) => <input id={id} className="entrada num" value={ref} onChange={(e) => setRef(e.target.value)} />}</Campo>
      </div>
      <Pie alCerrar={alCerrar} texto="Registrar pago" alEnviar={async () => { await api("/api/finanzas", { accion: "pago_liquidacion", id: l.id, neto_recibido_centavos: monto, recibido_en: fechaR, referencia_bancaria: ref }); await alListo(); }} />
    </Dialogo>
  );
}

function FormaExtracto({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => Promise<void> }) {
  const bancos = useDatos<{ config: { bancos_aceptados: string[] } }>("/api/configuracion").datos?.config.bancos_aceptados ?? [];
  const [banco, setBanco] = useState(""), [csv, setCsv] = useState("");
  const [r, setR] = useState<{ nuevas: number; repetidas: number; conciliadas: number; errores: string[] } | null>(null);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Importar extracto bancario" ancho="max-w-2xl">
      <p className="text-oregano mb-3">Pega el CSV con columnas fecha;referencia;descripcion;monto (fecha AAAA-MM-DD). Las filas repetidas se ignoran y las transferencias que coinciden se concilian solas.</p>
      <Campo etiqueta="Banco">{(id) => <select id={id} className="entrada" value={banco} onChange={(e) => setBanco(e.target.value)}><option value="">Selecciona</option>{bancos.map((b) => <option key={b}>{b}</option>)}</select>}</Campo>
      <Campo etiqueta="Contenido del archivo" className="mt-3">{(id) => <textarea id={id} className="entrada font-mono text-[13px] min-h-40" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"fecha;referencia;descripcion;monto\n2026-12-08;ABC123;Transferencia cliente;12.50"} />}</Campo>
      <label className="block mt-2 text-[14px]">O elige el archivo: <input type="file" accept=".csv,text/csv,text/plain" className="ml-2" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} /></label>
      {r && <div className="mt-3"><Nota tono={r.errores.length ? "ambar" : "albahaca"}>{r.nuevas} movimientos nuevos, {r.repetidas} repetidos, {r.conciliadas} conciliados.{r.errores.length ? ` Errores: ${r.errores.slice(0, 5).join("; ")}` : ""}</Nota></div>}
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={r ? () => void alListo() : alCerrar}>{r ? "Listo" : "Volver"}</Boton><Boton variante="primario" disabled={!banco || !csv.trim()} onClick={async () => setR(await api("/api/finanzas", { accion: "extracto", banco, csv }))}>Importar</Boton></div>
    </Dialogo>
  );
}
