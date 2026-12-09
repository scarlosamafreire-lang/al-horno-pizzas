"use client";
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { CANAL, hora, menos, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, EntradaDolares, ErrorCarga, Nota, Panel, Pestanas, useAvisos } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";
import { ColaPedidos } from "@/components/cola";
import { usePuede } from "@/components/marco";

type Resumen = { efectivo_esperado_centavos: number; ventas: Record<string, number>; ingresos: number; retiros: number; gastos_efectivo: number; reembolsos: number; pendientes: Record<string, number>; por_canal: { canal: string; pedidos: number; total_centavos: number }[]; nota_plataformas: string;
  conciliacion?: { metodo: string; cobrado_centavos: number; reembolsado_centavos: number; neto_centavos: number; operaciones: number }[];
  por_usuario?: { usuario: string; tipo: string; metodo: string; total_centavos: number; operaciones: number }[];
  transferencias_por_verificar_centavos?: number; pagos_anulados?: number; pedidos_pago_mixto?: number; devoluciones?: { cantidad: number; valor_centavos: number } };
type DatosCaja = { turno: { id: string; numero: number; abierto_en: string; fondo_inicial_centavos: string } | null; resumen: Resumen | null; alertas: Record<string, unknown[]>; movimientos: { id: string; en: string; tipo: string; metodo: string; monto_centavos: string; concepto: string; usuario: string }[];
  turnos: { id: string; numero: number; abierto_en: string; cerrado_en: string | null; estado: string; efectivo_esperado_centavos: string | null; efectivo_contado_centavos: string | null; diferencia_centavos: string | null }[] };

export function Caja() {
  const { datos, error, recargar } = useDatos<DatosCaja>("/api/caja", { vivo: true, intervalo: 30000 });
  const [abierto, setAbierto] = useState<string | null>(null);
  const [vista, setVista] = useState<"cola" | "turno">("cola");
  const [forma, setForma] = useState<null | "abrir" | "cerrar" | "retiro" | "ingreso">(null);
  const puede = usePuede();
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const a = datos.alertas as Record<string, { id: string; numero: number }[]>;
  return (
    <div>
      <Encabezado titulo="Caja" descripcion={datos.turno ? `Turno ${datos.turno.numero} abierto desde las ${hora(datos.turno.abierto_en)}.` : "No hay turno abierto: ábrelo para cobrar."}
        acciones={puede("caja.turno") && (datos.turno ? <>
          <Boton onClick={() => setForma("ingreso")}>Ingreso de efectivo</Boton><Boton onClick={() => setForma("retiro")}>Retiro de efectivo</Boton>
          <Boton variante="primario" onClick={() => setForma("cerrar")}>Cerrar turno</Boton></> : <Boton variante="primario" grande onClick={() => setForma("abrir")}>Abrir turno</Boton>)} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Indicador titulo="Transferencias por verificar" valor={a.transferencias?.length ?? 0} urgente />
        <Indicador titulo="Plataformas por aceptar" valor={a.externos_por_aceptar?.length ?? 0} urgente />
        <Indicador titulo="Impresiones con problema" valor={a.impresion?.length ?? 0} urgente enlace="/impresion" />
        <Indicador titulo="Pedidos demorados" valor={a.demorados?.length ?? 0} urgente />
      </div>
      <Pestanas etiqueta="Vista de caja" valor={vista} alCambiar={setVista} opciones={[{ valor: "cola", texto: "Pedidos en vivo" }, { valor: "turno", texto: "Turno y arqueo" }]} />
      {vista === "cola" ? <ColaPedidos alAbrir={setAbierto} /> : (
        <div className="grid lg:grid-cols-2 gap-5">
          {datos.resumen ? (
            <Panel titulo="Resumen del turno">
              <dl className="grid grid-cols-[1fr_auto] gap-y-1 num">
                <dt>Fondo inicial</dt><dd className="text-right">{usd(datos.turno?.fondo_inicial_centavos)}</dd>
                <dt>Ventas en efectivo</dt><dd className="text-right">{usd(datos.resumen.ventas.efectivo)}</dd>
                <dt>Ingresos manuales</dt><dd className="text-right">{usd(datos.resumen.ingresos)}</dd>
                <dt>Retiros, gastos y reembolsos</dt><dd className="text-right">{menos(datos.resumen.retiros + datos.resumen.gastos_efectivo + datos.resumen.reembolsos)}</dd>
                <dt className="font-semibold border-t border-linea pt-1">Efectivo esperado</dt><dd className="text-right font-semibold border-t border-linea pt-1 cifra text-[1.6rem]">{usd(datos.resumen.efectivo_esperado_centavos)}</dd>
                <dt className="text-oregano mt-2">Tarjeta</dt><dd className="text-right mt-2">{usd(datos.resumen.ventas.tarjeta)}</dd>
                <dt className="text-oregano">Transferencia verificada</dt><dd className="text-right">{usd(datos.resumen.ventas.transferencia)}</dd>
              </dl>
              {datos.resumen.conciliacion && <>
                <h3 className="font-semibold mt-4 mb-1">Conciliación por forma de pago</h3>
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Conciliación por forma de pago"><table className="tabla"><thead><tr><th>Forma</th><th className="der">Cobrado</th><th className="der">Reembolsado</th><th className="der">Neto</th></tr></thead>
                  <tbody>{datos.resumen.conciliacion.map((c) => <tr key={c.metodo}><td className="capitalize">{c.metodo} <span className="text-oregano text-[13px]">· {c.operaciones} cobro{c.operaciones === 1 ? "" : "s"}</span></td><td className="der">{usd(c.cobrado_centavos)}</td><td className="der">{c.reembolsado_centavos ? menos(c.reembolsado_centavos) : usd(0)}</td><td className="der font-semibold">{usd(c.neto_centavos)}</td></tr>)}</tbody></table></div>
                <p className="text-[13px] text-oregano mt-1">Transferencias por verificar (no cuentan como ingreso): <span className="num">{usd(datos.resumen.transferencias_por_verificar_centavos ?? 0)}</span> · pagos mixtos: {datos.resumen.pedidos_pago_mixto ?? 0} · pagos anulados: {datos.resumen.pagos_anulados ?? 0} · devoluciones: {datos.resumen.devoluciones?.cantidad ?? 0} (<span className="num">{usd(datos.resumen.devoluciones?.valor_centavos ?? 0)}</span>)</p>
              </>}
              {datos.resumen.por_usuario && datos.resumen.por_usuario.length > 0 && <>
                <h3 className="font-semibold mt-4 mb-1">Operaciones por usuario</h3>
                <ul className="text-[14px]">{Object.entries(datos.resumen.por_usuario.reduce<Record<string, { cobros: number; salidas: number; n: number }>>((acc, u) => {
                  const a = acc[u.usuario] ?? { cobros: 0, salidas: 0, n: 0 };
                  if (u.tipo === "venta" || u.tipo === "ingreso") a.cobros += u.total_centavos; else a.salidas += u.total_centavos;
                  a.n += u.operaciones; acc[u.usuario] = a; return acc;
                }, {})).map(([n, a]) => <li key={n} className="flex justify-between gap-3"><span>{n} · {a.n} operaci{a.n === 1 ? "ón" : "ones"}</span><span className="num">{usd(a.cobros)}{a.salidas ? <> · {menos(a.salidas)}</> : null}</span></li>)}</ul>
              </>}
              <h3 className="font-semibold mt-4 mb-1">Pedidos del turno por canal</h3>
              <ul className="text-[14px]">{datos.resumen.por_canal.map((c) => <li key={c.canal} className="flex justify-between"><span>{CANAL[c.canal]} · {c.pedidos}</span><span className="num">{usd(c.total_centavos)}</span></li>)}</ul>
              <p className="text-[13px] text-oregano mt-2">{datos.resumen.nota_plataformas}</p>
              {Object.values(datos.resumen.pendientes).some((n) => n > 0) && <div className="mt-3"><Nota>Antes de cerrar revisa: {datos.resumen.pendientes.por_cobrar} por cobrar, {datos.resumen.pendientes.por_verificar} transferencias por verificar, {datos.resumen.pendientes.sin_factura} ventas sin comprobante, {datos.resumen.pendientes.impresion} impresiones con problema.</Nota></div>}
            </Panel>
          ) : <Panel titulo="Turno"><p className="text-oregano">Abre un turno con el fondo de caja para empezar a cobrar.</p></Panel>}
          <Panel titulo="Movimientos del turno" sinRelleno>
            {datos.movimientos.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Hora</th><th>Concepto</th><th>Método</th><th className="der">Monto</th></tr></thead>
              <tbody>{datos.movimientos.map((m) => <tr key={m.id}><td className="num">{hora(m.en)}</td><td>{m.concepto}<span className="block text-[13px] text-oregano">{m.tipo} · {m.usuario}</span></td><td className="capitalize">{m.metodo}</td><td className={`der ${["retiro", "gasto", "reembolso"].includes(m.tipo) ? "text-pomodoro" : ""}`}>{["retiro", "gasto", "reembolso"].includes(m.tipo) ? "−" : ""}{usd(m.monto_centavos)}</td></tr>)}</tbody></table></div>
              : <p className="text-oregano px-4 pb-4">Sin movimientos todavía.</p>}
          </Panel>
          <Panel titulo="Turnos anteriores" sinRelleno className="lg:col-span-2">
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Turno</th><th>Apertura</th><th>Cierre</th><th className="der">Esperado</th><th className="der">Contado</th><th className="der">Diferencia</th></tr></thead>
              <tbody>{datos.turnos.map((t) => <tr key={t.id}><td className="num">{t.numero}</td><td>{hora(t.abierto_en)}</td><td>{t.cerrado_en ? hora(t.cerrado_en) : "Abierto"}</td><td className="der">{usd(t.efectivo_esperado_centavos)}</td><td className="der">{usd(t.efectivo_contado_centavos)}</td>
                <td className={`der ${Number(t.diferencia_centavos) ? "text-pomodoro font-semibold" : ""}`}>{usd(t.diferencia_centavos)}</td></tr>)}</tbody></table></div>
          </Panel>
        </div>
      )}
      <DetallePedido id={abierto} alCerrar={() => { setAbierto(null); void recargar(); }} />
      {forma && <FormaTurno tipo={forma} esperado={datos.resumen?.efectivo_esperado_centavos ?? 0} alCerrar={() => setForma(null)} alListo={() => { setForma(null); void recargar(); }} />}
    </div>
  );
}

function Indicador({ titulo, valor, urgente, enlace }: { titulo: string; valor: number; urgente?: boolean; enlace?: string }) {
  const caliente = urgente && valor > 0;
  const cuerpo = <><p className={`cifra text-[2.4rem] ${caliente ? "text-brasa" : ""}`}>{valor}</p><p className="text-[14px] text-carbon-2 leading-tight">{titulo}</p></>;
  const cls = `rounded-xl border p-3 block ${caliente ? "border-brasa/50 bg-brasa-claro/50" : "border-linea bg-papel"}`;
  return enlace && caliente ? <a href={enlace} className={cls}>{cuerpo}</a> : <div className={cls}>{cuerpo}</div>;
}

const DENOMINACIONES = [10000, 5000, 2000, 1000, 500, 100, 50, 25, 10, 5, 1];

function FormaTurno({ tipo, esperado, alCerrar, alListo }: { tipo: "abrir" | "cerrar" | "retiro" | "ingreso"; esperado: number; alCerrar: () => void; alListo: () => void }) {
  const [montoDirecto, setMonto] = useState<number | null>(null);
  const [texto, setTexto] = useState("");
  const [porBilletes, setPorBilletes] = useState(false);
  const [conteo, setConteo] = useState<Record<string, number>>({});
  const [lote, setLote] = useState<number | null>(null);
  const sumaConteo = DENOMINACIONES.reduce((s, d) => s + d * (conteo[d] ?? 0), 0);
  const monto = tipo === "cerrar" && porBilletes ? sumaConteo : montoDirecto;
  const avisar = useAvisos();
  const titulos = { abrir: "Abrir turno", cerrar: "Cerrar turno y arqueo", retiro: "Retiro de efectivo", ingreso: "Ingreso de efectivo" };
  const diferencia = tipo === "cerrar" && monto != null ? monto - esperado : 0;
  const enviar = async () => {
    const cuerpo = tipo === "abrir" ? { accion: "abrir", fondo_centavos: monto } : tipo === "cerrar" ? { accion: "cerrar", efectivo_contado_centavos: monto, observaciones: texto, denominaciones: porBilletes ? conteo : null, tarjeta_lote_centavos: lote } : { accion: tipo, monto_centavos: monto, concepto: texto };
    await api("/api/caja", cuerpo);
    avisar(tipo === "cerrar" ? "Turno cerrado. El resumen se envió a la impresora de caja." : tipo === "abrir" ? "Turno abierto." : "Movimiento registrado.");
    alListo();
  };
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={titulos[tipo]}>
      <div className="flex flex-col gap-3">
        {tipo === "cerrar" && <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" className="size-5" checked={porBilletes} onChange={(e) => setPorBilletes(e.target.checked)} />Contar por billetes y monedas</label>}
        {tipo === "cerrar" && porBilletes ? (
          <fieldset className="grid grid-cols-2 sm:grid-cols-3 gap-2"><legend className="sr-only">Conteo por denominación</legend>
            {DENOMINACIONES.map((d) => <label key={d} className="flex items-center justify-between gap-2 rounded-lg border border-linea px-2 py-1 text-[14px]"><span className="num">{usd(d)}</span>
              <input type="number" min={0} className="entrada num w-20 py-1" aria-label={`Cantidad de ${usd(d)}`} value={conteo[d] ?? ""} onChange={(e) => setConteo({ ...conteo, [d]: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></label>)}
            <p className="col-span-full num font-semibold">Contado {usd(sumaConteo)}</p>
          </fieldset>
        ) : <Campo etiqueta={tipo === "abrir" ? "Fondo de caja (USD)" : tipo === "cerrar" ? "Efectivo contado (USD)" : "Monto (USD)"}>{(id) => <EntradaDolares id={id} centavos={montoDirecto} alCambiar={setMonto} autoFocus />}</Campo>}
        {tipo === "cerrar" && <Campo etiqueta="Total del cierre de lote del datáfono (opcional)" ayuda="Se compara con lo registrado en tarjeta durante el turno.">{(id) => <EntradaDolares id={id} centavos={lote} alCambiar={setLote} />}</Campo>}
        {tipo === "cerrar" && <p className="num">Esperado {usd(esperado)}{monto != null && <> · Diferencia <strong className={diferencia ? "text-pomodoro" : "text-albahaca"}>{usd(diferencia)}</strong></>}</p>}
        {tipo !== "abrir" && <Campo etiqueta={tipo === "cerrar" ? "Observaciones (obligatorias si hay diferencia)" : "Concepto"}>{(id) => <input id={id} className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={200} />}</Campo>}
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" disabled={monto == null} onClick={enviar}>{titulos[tipo]}</Boton></div>
    </Dialogo>
  );
}
