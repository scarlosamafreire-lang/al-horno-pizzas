"use client";
// Ficha del pedido: la misma para caja, cocina, despacho y administración. Las acciones visibles dependen del
// estado y del rol; el servidor vuelve a validar cada una (permiso, estado y versión del pedido).
import { useState } from "react";
import { api, useDatos, useAhora, claveUnica } from "@/lib/cliente";
import { ACCION_CIERRE, CANAL, COMPROBANTE, IMPRESION, MODALIDAD, cantidad, fechaHora, hora, hoyEc, usd } from "@/lib/etiquetas";
import { usePuede } from "./marco";
import { Boton, Campo, Cronometro, BarraCalor, Dialogo, EntradaDolares, Insignia, InsigniaCanal, InsigniaEstado, InsigniaFiscal, InsigniaModalidad, InsigniaPago, Nota, Cargando, ErrorCarga, useAvisos, type Tiempo } from "./ui";

type Item = { id: string; cantidad: number; descripcion: string; extras: { nombre: string }[]; notas: string; total_centavos: string };
type Pedido = Record<string, unknown> & {
  id: string; numero: number; canal: string; modalidad: string; estado: string; estado_pago: string; estado_fiscal: string; version: number; total_centavos: string; subtotal_centavos: string;
  descuento_centavos: string; envio_centavos: string; mesa: string | null; nombre_cliente: string | null; cliente_nombre: string | null; cliente_telefono: string | null; direccion_entrega: string | null;
  referencia_entrega: string | null; referencia_retiro: string | null; hora_pactada: string | null; id_externo: string | null; notas: string | null; comanda_emitida_en: string | null;
  repartidor: string | null; evidencia_entrega: string | null; tiene_tracker: boolean; mapeo_incompleto: boolean; ingreso_manual: boolean; reserva_expira_en: string | null; motivo_cancelacion: string | null;
};
type Detalle = {
  pedido: Pedido; items: Item[]; tiempo: Tiempo;
  eventos: { en: string; tipo: string; de: string | null; a: string | null; actor: string; detalle: string }[];
  pagos: { id: string; metodo: string; monto_centavos: string; estado: string; banco: string | null; referencia_bancaria: string | null; fecha_abono: string | null; creado_en: string }[];
  comprobantes: { id: string; cod_doc: string; estab: string; pto_emi: string; secuencial: string; estado: string; importe_total_centavos: string; simulado: boolean; certificado_prueba: boolean; clave_acceso: string }[];
  impresion: { id: string; impresora_id: string; tipo: string; es_copia: boolean; copia_numero: number; estado: string; ultimo_error: string | null; creado_en: string }[];
  reservas: { nombre: string; unidad: string; cantidad: string; estado: string }[];
  consumo: { nombre: string; unidad: string; cantidad: string; costo: string }[];
};

export function DetallePedido({ id, alCerrar }: { id: string | null; alCerrar: () => void }) {
  return (
    <Dialogo abierto={Boolean(id)} alCerrar={alCerrar} titulo="Pedido" ancho="max-w-3xl">
      {id && <Contenido id={id} />}
    </Dialogo>
  );
}

function Contenido({ id }: { id: string }) {
  const { datos, error, recargar } = useDatos<Detalle>(`/api/pedidos/${id}`, { vivo: true, intervalo: 15000 });
  const ahora = useAhora();
  const puede = usePuede();
  const avisar = useAvisos();
  const [forma, setForma] = useState<null | "cobrar" | "verificar" | "factura" | "cancelar" | "despachar" | "entregar" | "rechazar">(null);
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const { pedido: p, items } = datos;
  const hacer = async (accion: string, extra: Record<string, unknown> = {}, ok?: string) => {
    const r = await api<{ advertencias?: string[]; url?: string; envio?: { estado: string } }>(`/api/pedidos/${id}/accion`, { accion, version: p.version, ...extra });
    if (r?.advertencias?.length) r.advertencias.forEach((a) => avisar(a, "error"));
    if (ok) avisar(ok);
    setForma(null);
    await recargar();
    return r;
  };
  const externo = p.canal === "pedidosya" || p.canal === "ubereats";
  const cerrado = ["finalizado", "cancelado"].includes(p.estado);
  const saldo = Number(p.total_centavos) - datos.pagos.filter((x) => x.estado === "confirmado").reduce((s, x) => s + Number(x.monto_centavos), 0);
  const cierre = ACCION_CIERRE[p.modalidad];
  const facturaVigente = datos.comprobantes.find((c) => c.cod_doc === "01" && !["devuelto", "no_autorizado", "anulado_nc"].includes(c.estado));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3 -mt-2">
        <div>
          <p className="condensada text-5xl font-bold leading-none num">#{p.numero}</p>
          <div className="flex flex-wrap gap-1.5 mt-2"><InsigniaCanal canal={p.canal} /><InsigniaModalidad modalidad={p.modalidad} mesa={p.mesa} /><InsigniaEstado estado={p.estado} /></div>
          <div className="flex flex-wrap gap-1.5 mt-1.5"><InsigniaPago estado={p.estado_pago} /><InsigniaFiscal estado={p.estado_fiscal} />{p.ingreso_manual && <Insignia tono="ambar">Ingreso manual</Insignia>}</div>
        </div>
        <div className="text-right">
          <p className="condensada text-3xl font-bold num">{usd(p.total_centavos)}</p>
          {saldo > 0 && !externo && p.estado !== "cancelado" && <p className="text-brasa font-semibold num">Saldo {usd(saldo)}</p>}
          {datos.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && <div className="mt-2 w-48 ml-auto"><Cronometro tiempo={datos.tiempo} ahora={ahora} /><BarraCalor tiempo={datos.tiempo} ahora={ahora} /></div>}
        </div>
      </div>

      {p.mapeo_incompleto && <Nota tono="pomodoro">Hay productos de la plataforma sin equivalencia en el menú. Completa el mapeo en Canales antes de aceptar.</Nota>}
      {p.estado === "pendiente_pago" && p.estado_pago === "por_verificar" && <Nota tono="brasa">El cliente avisó que transfirió. Verifica el abono en la banca en línea; una captura de pantalla no es prueba de pago.</Nota>}
      {p.estado === "pendiente_pago" && p.reserva_expira_en && <Nota>Insumos reservados hasta las {hora(p.reserva_expira_en)}. Después, al verificar el pago se vuelve a comprobar la disponibilidad.</Nota>}
      {p.motivo_cancelacion && <Nota tono="pomodoro">Cancelado: {p.motivo_cancelacion}</Nota>}

      <section className="grid md:grid-cols-[1.4fr_1fr] gap-5">
        <div>
          <h3 className="font-semibold mb-2">Productos</h3>
          <ul className="divide-y divide-harina-2">
            {items.map((i) => (
              <li key={i.id} className="py-2 flex justify-between gap-3">
                <div><span className="num font-bold">{i.cantidad}×</span> {i.descripcion}
                  {i.extras?.length > 0 && <p className="text-[14px] text-carbon-2">Con {i.extras.map((x) => x.nombre).join(", ")}</p>}
                  {i.notas && <p className="text-[14px] text-brasa">Nota: {i.notas}</p>}
                </div>
                <span className="num">{usd(i.total_centavos)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 text-[14px] grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 num">
            <dt className="text-oregano">Subtotal</dt><dd className="text-right">{usd(p.subtotal_centavos)}</dd>
            {Number(p.descuento_centavos) > 0 && <><dt className="text-oregano">Descuento</dt><dd className="text-right">−{usd(p.descuento_centavos)}</dd></>}
            {Number(p.envio_centavos) > 0 && <><dt className="text-oregano">Envío</dt><dd className="text-right">{usd(p.envio_centavos)}</dd></>}
            <dt className="font-semibold">Total (IVA incluido)</dt><dd className="text-right font-semibold">{usd(p.total_centavos)}</dd>
          </dl>
        </div>
        <div className="text-[14px] flex flex-col gap-1">
          <h3 className="font-semibold text-[15px] mb-1">Entrega</h3>
          {(p.cliente_nombre || p.nombre_cliente) && <p>{p.cliente_nombre ?? p.nombre_cliente}{p.cliente_telefono ? ` · ${p.cliente_telefono}` : ""}</p>}
          {p.modalidad === "servir" && <p>Mesa {p.mesa ?? "sin asignar"}</p>}
          {p.direccion_entrega && <p>{p.direccion_entrega}{p.referencia_entrega ? ` (${p.referencia_entrega})` : ""}</p>}
          {p.referencia_retiro && <p>Retira: {p.referencia_retiro}</p>}
          {p.hora_pactada && <p>Hora pactada: {hora(p.hora_pactada)}</p>}
          {p.id_externo && <p>{CANAL[p.canal]}: <span className="num">{p.id_externo}</span></p>}
          {p.repartidor && <p>Repartidor: {p.repartidor}</p>}
          {p.evidencia_entrega && <p>Evidencia: {p.evidencia_entrega}</p>}
          {p.notas && <p className="text-brasa">Nota: {p.notas}</p>}
          <p className="text-oregano">Comanda: {p.comanda_emitida_en ? hora(p.comanda_emitida_en) : "sin emitir"}</p>
        </div>
      </section>

      {!cerrado && (
        <section className="flex flex-wrap gap-2 border-t border-linea pt-4" aria-label="Acciones del pedido">
          {p.estado === "recibido" && externo && puede("pedidos.gestionar") && <>
            <Boton variante="primario" grande onClick={() => hacer("aceptar", {}, "Pedido aceptado y enviado a cocina.")}>Aceptar y enviar a cocina</Boton>
            <Boton variante="peligro" grande onClick={() => setForma("rechazar")}>Rechazar</Boton>
          </>}
          {p.estado === "pendiente_pago" && p.canal === "whatsapp" && puede("caja.verificar_transferencias") &&
            <Boton variante="primario" grande onClick={() => setForma("verificar")}>Verificar transferencia</Boton>}
          {p.estado === "confirmado" && !p.comanda_emitida_en && (p.canal !== "whatsapp" || p.estado_pago === "pagado") && (puede("pos.vender") || puede("pedidos.gestionar")) &&
            <Boton variante="primario" grande onClick={() => hacer("emitir_comanda", {}, "Comanda enviada a cocina.")}>Enviar comanda a cocina</Boton>}
          {p.estado === "en_preparacion" && puede("cocina.operar") && <Boton variante="brasa" grande onClick={() => hacer("en_horno")}>Al horno</Boton>}
          {["en_preparacion", "en_horno"].includes(p.estado) && puede("cocina.operar") && <Boton variante="primario" grande onClick={() => hacer("listo", {}, `Pedido #${p.numero} listo.`)}>Marcar listo</Boton>}
          {p.estado === "listo" && (puede("despacho.operar") || puede("pedidos.gestionar")) && (p.modalidad === "domicilio"
            ? <Boton variante="primario" grande onClick={() => setForma("despachar")}>{cierre.texto}</Boton>
            : <Boton variante="primario" grande onClick={() => hacer(cierre.accion, {}, "Pedido cerrado.")}>{cierre.texto}</Boton>)}
          {p.estado === "en_camino" && (puede("despacho.operar") || puede("pedidos.gestionar")) && <Boton variante="primario" grande onClick={() => setForma("entregar")}>Confirmar entrega</Boton>}
          {!externo && ["pendiente"].includes(p.estado_pago) && p.canal === "mostrador" && puede("pos.vender") && <Boton variante="primario" grande onClick={() => setForma("cobrar")}>Cobrar {usd(saldo)}</Boton>}
          {puede("pedidos.cancelar") && <Boton variante="peligro" onClick={() => setForma("cancelar")}>Cancelar pedido</Boton>}
        </section>
      )}
      <section className="flex flex-wrap gap-2" aria-label="Documentos">
        {["pagado", "pagado_plataforma"].includes(p.estado_pago) && !facturaVigente && p.estado !== "cancelado" && puede("facturacion.emitir") && <Boton variante="secundario" onClick={() => setForma("factura")}>Emitir factura</Boton>}
        {puede("pos.vender") && !externo && p.estado !== "cancelado" && <>
          {p.estado_pago === "pendiente" && <Boton onClick={() => hacer("precuenta", {}, "Precuenta enviada a la impresora de caja.")}>Imprimir precuenta</Boton>}
          {p.estado_pago === "pagado" && <Boton onClick={() => hacer("ticket", {}, "Ticket interno enviado a la impresora de caja.")}>Imprimir ticket interno</Boton>}
        </>}
        {!externo && puede("pedidos.gestionar") && p.estado !== "cancelado" && <Boton onClick={async () => {
          const r = await hacer("tracker_nuevo");
          if (r?.url) { await navigator.clipboard?.writeText(r.url).catch(() => {}); avisar("Enlace nuevo copiado. El anterior dejó de funcionar."); }
        }}>{p.tiene_tracker ? "Generar enlace nuevo de seguimiento" : "Crear enlace de seguimiento"}</Boton>}
        {p.tiene_tracker && puede("pedidos.gestionar") && <Boton variante="fantasma" onClick={() => hacer("tracker_revocar", {}, "Enlace de seguimiento desactivado.")}>Desactivar enlace</Boton>}
      </section>

      {datos.pagos.length > 0 && <Bloque titulo="Pagos">
        <table className="tabla"><tbody>{datos.pagos.map((x) => <tr key={x.id}><td>{hora(x.creado_en)}</td><td className="capitalize">{x.metodo}{x.banco ? ` · ${x.banco} ${x.referencia_bancaria}` : ""}</td><td>{x.estado}</td><td className="der">{usd(x.monto_centavos)}</td></tr>)}</tbody></table>
      </Bloque>}
      {datos.comprobantes.length > 0 && <Bloque titulo="Comprobantes electrónicos">
        <ul className="flex flex-col gap-2">{datos.comprobantes.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
            <span>{c.cod_doc === "01" ? "Factura" : "Nota de crédito"} <span className="num">{c.estab}-{c.pto_emi}-{String(c.secuencial).padStart(9, "0")}</span> · {COMPROBANTE[c.estado]}
              {(c.simulado || c.certificado_prueba) && <Insignia tono="ambar" className="ml-2">Simulado, sin validez tributaria</Insignia>}</span>
            <span className="flex gap-3"><a className="underline" href={`/api/facturacion/${c.id}/ride`} target="_blank" rel="noopener">RIDE (PDF)</a><a className="underline" href={`/api/facturacion/${c.id}/xml`}>XML</a></span>
          </li>))}</ul>
      </Bloque>}
      {datos.impresion.length > 0 && <Bloque titulo="Impresión">
        <ul className="text-[14px] flex flex-col gap-1">{datos.impresion.map((t) => <li key={t.id}>{hora(t.creado_en)} · {t.tipo}{t.es_copia ? ` (copia ${t.copia_numero})` : ""} en {t.impresora_id}: <strong className={t.estado === "impreso" ? "" : "text-pomodoro"}>{IMPRESION[t.estado]}</strong>{t.ultimo_error ? ` — ${t.ultimo_error}` : ""}</li>)}</ul>
        {datos.impresion.some((t) => ["error", "incierto"].includes(t.estado)) && <p className="text-[14px] mt-1">Resuelve o reimprime desde <a className="underline" href="/impresion">Impresoras</a>.</p>}
      </Bloque>}
      {(datos.consumo.length > 0 || datos.reservas.length > 0) && <Bloque titulo={datos.consumo.length ? "Insumos consumidos (según la fórmula congelada)" : "Insumos reservados"}>
        <ul className="text-[14px] columns-1 sm:columns-2 gap-6">{(datos.consumo.length ? datos.consumo : datos.reservas).map((c, i) => <li key={i} className="flex justify-between gap-3 break-inside-avoid"><span>{c.nombre}</span><span className="num">{cantidad(c.cantidad, c.unidad)}{"costo" in c && c.costo != null ? ` · ${usd(Math.round(Number(c.costo)))}` : "estado" in c ? ` · ${c.estado}` : ""}</span></li>)}</ul>
      </Bloque>}
      <Bloque titulo="Historial">
        <ol className="text-[14px] flex flex-col gap-1.5 border-l-2 border-linea pl-3">{datos.eventos.map((e, i) => <li key={i}><span className="num text-oregano">{hora(e.en)}</span> {e.detalle || e.tipo}{e.a && !e.detalle ? ` → ${e.a}` : ""} <span className="text-oregano">· {e.actor.replace(/^\w+:/, "")}</span></li>)}</ol>
      </Bloque>

      {forma === "cobrar" && <FormaCobro saldo={saldo} alCerrar={() => setForma(null)} alCobrar={(d) => hacer("cobrar", d)} />}
      {forma === "verificar" && <FormaVerificar total={Number(p.total_centavos)} alCerrar={() => setForma(null)} alVerificar={(d) => hacer("verificar_transferencia", d, "Abono verificado. La comanda salió a cocina.")} alRechazar={(m) => hacer("rechazar_transferencia", { motivo: m }, "Aviso de transferencia rechazado.")} />}
      {forma === "factura" && <FormaFactura total={Number(p.total_centavos)} alCerrar={() => setForma(null)} alEmitir={async (c) => { const r = await hacer("factura", { comprador: c }); avisar(`Factura ${r?.envio?.estado === "autorizado_simulado" ? "firmada y aceptada por el simulador (sin validez tributaria)" : r?.envio?.estado === "autorizado" ? "autorizada por el SRI" : `en estado: ${COMPROBANTE[r?.envio?.estado ?? ""] ?? r?.envio?.estado}`}.`); }} />}
      {forma === "cancelar" && <FormaTexto titulo={`Cancelar pedido #${p.numero}`} etiqueta="Motivo de la cancelación" boton="Cancelar pedido" peligro
        aviso={p.comanda_emitida_en ? "La comanda ya salió: los insumos consumidos quedan registrados como merma." : "Se liberan los insumos reservados."} alCerrar={() => setForma(null)} alEnviar={(m) => hacer("cancelar", { motivo: m }, "Pedido cancelado.")} />}
      {forma === "rechazar" && <FormaTexto titulo="Rechazar pedido de plataforma" etiqueta="Motivo (se informa a la plataforma cuando la integración esté activa)" boton="Rechazar pedido" peligro alCerrar={() => setForma(null)} alEnviar={(m) => hacer("rechazar", { motivo: m }, "Pedido rechazado.")} />}
      {forma === "despachar" && <FormaTexto titulo={`Despachar #${p.numero}`} etiqueta={externo ? `Repartidor de ${CANAL[p.canal]} (nombre o código)` : "Repartidor"} boton="Entregar al repartidor" alCerrar={() => setForma(null)} alEnviar={(r) => hacer("despachar", { repartidor: r }, "Pedido en camino.")} />}
      {forma === "entregar" && <FormaTexto titulo={`Confirmar entrega #${p.numero}`} etiqueta="Evidencia de entrega (quién recibió, código o confirmación de la plataforma)" boton="Confirmar entrega" alCerrar={() => setForma(null)} alEnviar={(e) => hacer("confirmar_entrega", { evidencia: e }, "Entrega confirmada.")} />}
    </div>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section className="border-t border-linea pt-3"><h3 className="font-semibold mb-2">{titulo}</h3>{children}</section>;
}

function FormaTexto({ titulo, etiqueta, boton, aviso, peligro, alCerrar, alEnviar }: { titulo: string; etiqueta: string; boton: string; aviso?: string; peligro?: boolean; alCerrar: () => void; alEnviar: (t: string) => Promise<unknown> }) {
  const [t, setT] = useState("");
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={titulo}>
      {aviso && <div className="mb-3"><Nota>{aviso}</Nota></div>}
      <Campo etiqueta={etiqueta}>{(id) => <textarea id={id} className="entrada" value={t} onChange={(e) => setT(e.target.value)} maxLength={200} autoFocus />}</Campo>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante={peligro ? "peligro" : "primario"} disabled={t.trim().length < 2} onClick={() => alEnviar(t.trim())}>{boton}</Boton></div>
    </Dialogo>
  );
}

function FormaCobro({ saldo, alCerrar, alCobrar }: { saldo: number; alCerrar: () => void; alCobrar: (d: Record<string, unknown>) => Promise<unknown> }) {
  const [metodo, setMetodo] = useState<"efectivo" | "tarjeta" | "transferencia">("efectivo");
  const [monto, setMonto] = useState<number | null>(saldo);
  const [recibido, setRecibido] = useState<number | null>(null);
  const [banco, setBanco] = useState(""), [ref, setRef] = useState(""), [fechaAbono, setFecha] = useState(hoyEc());
  const [clave] = useState(claveUnica);
  const bancos = useDatos<{ config: { bancos_aceptados: string[] } }>(metodo === "transferencia" ? "/api/configuracion" : null).datos?.config.bancos_aceptados ?? [];
  const cambio = metodo === "efectivo" && recibido != null && monto != null ? recibido - monto : 0;
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={`Cobrar ${usd(saldo)}`}>
      <div role="radiogroup" aria-label="Forma de pago" className="grid grid-cols-3 gap-2 mb-4">
        {(["efectivo", "tarjeta", "transferencia"] as const).map((m) => <button key={m} role="radio" aria-checked={metodo === m} onClick={() => setMetodo(m)} className={`min-h-12 rounded-lg border font-semibold capitalize ${metodo === m ? "bg-albahaca text-white border-albahaca" : "bg-papel border-linea"}`}>{m}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Monto a cobrar (USD)">{(id) => <EntradaDolares id={id} centavos={monto} alCambiar={setMonto} />}</Campo>
        {metodo === "efectivo" && <Campo etiqueta="Efectivo recibido">{(id) => <EntradaDolares id={id} centavos={recibido} alCambiar={setRecibido} autoFocus />}</Campo>}
        {metodo === "transferencia" && <>
          <Campo etiqueta="Banco">{(id) => <select id={id} className="entrada" value={banco} onChange={(e) => setBanco(e.target.value)}><option value="">Selecciona</option>{bancos.map((b) => <option key={b}>{b}</option>)}</select>}</Campo>
          <Campo etiqueta="Referencia bancaria">{(id) => <input id={id} className="entrada num" value={ref} onChange={(e) => setRef(e.target.value)} />}</Campo>
          <Campo etiqueta="Fecha del abono">{(id) => <input id={id} type="date" className="entrada" value={fechaAbono} onChange={(e) => setFecha(e.target.value)} />}</Campo>
        </>}
      </div>
      {metodo === "efectivo" && recibido != null && <p className={`mt-3 condensada text-2xl font-bold num ${cambio < 0 ? "text-pomodoro" : ""}`}>{cambio < 0 ? `Faltan ${usd(-cambio)}` : `Cambio ${usd(cambio)}`}</p>}
      {metodo === "transferencia" && <p className="mt-3 text-[14px] text-oregano">Registra la transferencia solo después de ver el abono en la banca en línea.</p>}
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" grande disabled={!monto || (metodo === "efectivo" && recibido != null && cambio < 0)} onClick={() => alCobrar({ metodo, monto_centavos: monto, recibido_centavos: metodo === "efectivo" ? recibido ?? monto : undefined, banco, referencia: ref, fecha_abono: fechaAbono, clave_idempotencia: clave })}>Registrar cobro</Boton></div>
    </Dialogo>
  );
}

function FormaVerificar({ total, alCerrar, alVerificar, alRechazar }: { total: number; alCerrar: () => void; alVerificar: (d: Record<string, unknown>) => Promise<unknown>; alRechazar: (m: string) => Promise<unknown> }) {
  const bancos = useDatos<{ config: { bancos_aceptados: string[] } }>("/api/configuracion").datos?.config.bancos_aceptados ?? [];
  const [banco, setBanco] = useState(""), [ref, setRef] = useState(""), [fechaAbono, setFecha] = useState(hoyEc()), [monto, setMonto] = useState<number | null>(null);
  const [visto, setVisto] = useState(false);
  const [clave] = useState(claveUnica);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Verificar transferencia">
      <Nota tono="brasa">Abre la banca en línea y busca el abono. Escribe los datos tal como aparecen en el banco, no los de la captura del cliente.</Nota>
      <div className="grid grid-cols-2 gap-3 mt-4">
        <Campo etiqueta="Banco donde se ve el abono">{(id) => <select id={id} className="entrada" value={banco} onChange={(e) => setBanco(e.target.value)}><option value="">Selecciona</option>{bancos.map((b) => <option key={b}>{b}</option>)}</select>}</Campo>
        <Campo etiqueta="Referencia en el banco">{(id) => <input id={id} className="entrada num" value={ref} onChange={(e) => setRef(e.target.value)} />}</Campo>
        <Campo etiqueta="Fecha del abono">{(id) => <input id={id} type="date" className="entrada" value={fechaAbono} onChange={(e) => setFecha(e.target.value)} />}</Campo>
        <Campo etiqueta="Monto acreditado (USD)" ayuda={`Debe ser exactamente ${usd(total)}`}>{(id) => <EntradaDolares id={id} centavos={monto} alCambiar={setMonto} />}</Campo>
      </div>
      <label className="flex items-start gap-2 mt-4 text-[15px]"><input type="checkbox" className="size-5 mt-0.5" checked={visto} onChange={(e) => setVisto(e.target.checked)} />Vi el abono acreditado en la cuenta del negocio.</label>
      <div className="flex flex-wrap justify-between gap-2 mt-4">
        <Boton variante="peligro" onClick={() => alRechazar("Abono no encontrado en el banco")}>No aparece en el banco</Boton>
        <Boton variante="primario" grande disabled={!visto || !banco || !ref || monto == null} onClick={() => alVerificar({ banco, referencia: ref, fecha_abono: fechaAbono, monto_centavos: monto, clave_idempotencia: clave })}>Confirmar pago y enviar a cocina</Boton>
      </div>
    </Dialogo>
  );
}

function FormaFactura({ total, alCerrar, alEmitir }: { total: number; alCerrar: () => void; alEmitir: (c: Record<string, unknown>) => Promise<unknown> }) {
  const limite = total > 5000;
  const [tipo, setTipo] = useState<"consumidor_final" | "cedula" | "ruc" | "pasaporte">(limite ? "cedula" : "consumidor_final");
  const [identificacion, setId] = useState(""), [razon, setRazon] = useState(""), [direccion, setDir] = useState(""), [email, setEmail] = useState("");
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Emitir factura electrónica">
      <Nota>Entorno de pruebas: la factura se firma con un certificado ficticio y el SRI se simula. No tiene validez tributaria.</Nota>
      <div className="grid grid-cols-2 gap-3 mt-4">
        <Campo etiqueta="Comprador" className="col-span-2">{(id) => (
          <select id={id} className="entrada" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            <option value="consumidor_final" disabled={limite}>Consumidor final{limite ? " (no disponible: más de USD 50)" : ""}</option>
            <option value="cedula">Con cédula</option><option value="ruc">Con RUC</option><option value="pasaporte">Con pasaporte</option>
          </select>)}</Campo>
        {tipo !== "consumidor_final" && <>
          <Campo etiqueta="Identificación">{(id) => <input id={id} className="entrada num" value={identificacion} onChange={(e) => setId(e.target.value)} />}</Campo>
          <Campo etiqueta="Nombre o razón social">{(id) => <input id={id} className="entrada" value={razon} onChange={(e) => setRazon(e.target.value)} />}</Campo>
          <Campo etiqueta="Dirección" className="col-span-2">{(id) => <input id={id} className="entrada" value={direccion} onChange={(e) => setDir(e.target.value)} />}</Campo>
        </>}
        <Campo etiqueta="Correo para el RIDE (opcional)" className="col-span-2" ayuda="En esta fase no se envían correos.">{(id) => <input id={id} type="email" className="entrada" value={email} onChange={(e) => setEmail(e.target.value)} />}</Campo>
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" onClick={() => alEmitir({ tipo, identificacion, razon_social: razon, direccion, email: email || undefined })}>Emitir factura de {usd(total)}</Boton></div>
    </Dialogo>
  );
}

/** Tarjeta-ticket compacta para listas, colas y tableros. */
export function TicketPedido({ p, ahora, alAbrir, children }: { p: Record<string, unknown> & { id: string; numero: number; canal: string; modalidad: string; estado: string; mesa?: string | null; resumen?: string | null; tiempo?: Tiempo; total_centavos?: string; estado_pago?: string; impresion_problemas?: number; alerta?: boolean; nombre_cliente?: string | null; id_externo?: string | null; hora_pactada?: string | null; referencia_retiro?: string | null }; ahora: number; alAbrir?: () => void; children?: React.ReactNode }) {
  const tarde = p.tiempo?.retrasado || (p.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && (ahora - new Date(p.tiempo.desde).getTime()) / 60000 > p.tiempo.eta_max);
  return (
    <article className={`ticket p-3 pt-4 flex flex-col gap-2 ${tarde ? "ring-2 ring-pomodoro" : ""}`} aria-label={`Pedido ${p.numero}`}>
      <div className="flex items-start justify-between gap-2">
        <button onClick={alAbrir} className="condensada text-3xl font-bold leading-none num hover:underline text-left" aria-label={`Abrir pedido ${p.numero}`}>#{p.numero}</button>
        <div className="flex flex-wrap justify-end gap-1"><InsigniaCanal canal={p.canal} /><InsigniaModalidad modalidad={p.modalidad} mesa={p.mesa} /></div>
      </div>
      {p.resumen && <p className="text-[15px] leading-snug">{p.resumen}</p>}
      {(p.hora_pactada || p.referencia_retiro || p.id_externo) && <p className="text-[13px] text-carbon-2">{[p.hora_pactada && `Para las ${hora(p.hora_pactada)}`, p.referencia_retiro && `Retira ${p.referencia_retiro}`, p.id_externo && `${CANAL[p.canal]} ${p.id_externo}`].filter(Boolean).join(" · ")}</p>}
      {p.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && <div><Cronometro tiempo={p.tiempo} ahora={ahora} /><BarraCalor tiempo={p.tiempo} ahora={ahora} /></div>}
      <div className="flex flex-wrap gap-1"><InsigniaEstado estado={p.estado} />{p.estado_pago && <InsigniaPago estado={p.estado_pago} />}
        {(p.impresion_problemas ?? 0) > 0 && <Insignia tono="pomodoro">Impresión con error</Insignia>}{p.alerta && <Insignia tono="pomodoro">Revisar</Insignia>}</div>
      {children}
    </article>
  );
}

export { MODALIDAD };
