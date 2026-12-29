"use client";
// Ficha del pedido: la misma para caja, cocina, despacho y administración. Las acciones visibles dependen del
// estado y del rol; el servidor vuelve a validar cada una (permiso, estado y versión del pedido).
import { useState } from "react";
import { api, useDatos, useAhora, claveUnica } from "@/lib/cliente";
import { ACCION_CIERRE, CANAL, COMPROBANTE, IMPRESION, MODALIDAD, cantidad, fechaHora, hora, hoyEc, menos, usd } from "@/lib/etiquetas";
import { usePuede } from "./marco";
import { BuscadorCliente, type ClienteBuscado } from "./buscador-cliente";
import { Boton, Campo, Cronometro, HorasPedido, BarraCalor, Dialogo, EntradaDolares, Insignia, InsigniaCanal, InsigniaEstado, InsigniaFiscal, InsigniaModalidad, InsigniaPago, Nota, Cargando, ErrorCarga, useAvisos, type Tiempo } from "./ui";

type Item = { id: string; cantidad: number; descripcion: string; extras: { nombre: string; incluido?: boolean }[]; notas: string; total_centavos: string };
type Pedido = Record<string, unknown> & {
  id: string; numero: number; canal: string; modalidad: string; estado: string; estado_pago: string; estado_fiscal: string; version: number; total_centavos: string; subtotal_centavos: string;
  descuento_centavos: string; envio_centavos: string; mesa: string | null; nombre_cliente: string | null; cliente_nombre: string | null; cliente_telefono: string | null; direccion_entrega: string | null;
  referencia_entrega: string | null; referencia_retiro: string | null; hora_pactada: string | null; id_externo: string | null; notas: string | null; comanda_emitida_en: string | null; horno_en: string | null; creado_en: string; cliente_id: string | null; cliente_tipo_identificacion: string | null; cliente_identificacion: string | null; cliente_email: string | null; cliente_direccion: string | null;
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
  versiones: { revision: number; en: string; actor: string; motivo: string; diferencia_centavos: string | number; cambios: { tipo: string; descripcion: string; antes?: string; despues?: string }[]; totales: { total_centavos?: number } }[];
  devoluciones: { numero: number; tipo: string; motivo: string; destino_insumos: string; valor_centavos: string; reembolso_centavos: string; sin_reembolso_motivo: string | null; tratamiento_fiscal: string; creado_en: string; usuario: string; lineas: { descripcion: string; cantidad: number }[] | null }[];
  reembolsos: { metodo: string; monto_centavos: string; referencia: string | null; motivo: string; en: string; usuario: string }[];
  saldos: { total_centavos: number; cobrado_neto_centavos: number; devuelto_centavos: number; pendiente_centavos: number };
  devolvible: Devolvible[] | null;
};
type ItemCompleto = Omit<Item, "extras"> & { producto_id: string; tamano_id: string | null; masa_id: string | null; extras: { extra_id: string; nombre: string; incluido?: boolean }[] };
const TRATAMIENTO: Record<string, string> = { sin_comprobante: "Sin comprobante", nota_credito: "Nota de crédito (simulada)", interno_consumidor_final: "Movimiento interno (factura a consumidor final)", plataforma: "Reembolso a cargo de la plataforma" };
const EDITABLE = ["recibido", "pendiente_pago", "confirmado", "en_preparacion", "en_horno"];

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
  const [forma, setForma] = useState<null | "cobrar" | "verificar" | "factura" | "cancelar" | "despachar" | "entregar" | "rechazar" | "editar" | "devolver" | "saldo">(null);
  const limiteDev = useDatos<{ config: { devolucion_limite_caja_centavos?: number } }>(forma === "devolver" ? "/api/configuracion" : null).datos?.config.devolucion_limite_caja_centavos ?? null;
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
  // saldo neto de reembolsos y devoluciones: positivo = por cobrar; negativo = a favor del cliente
  const saldo = datos.saldos?.pendiente_centavos ?? Number(p.total_centavos);
  const aFavor = !externo && saldo < 0 && !["finalizado", "cancelado"].includes(p.estado) ? -saldo : 0;
  const puedeEditar = !externo && EDITABLE.includes(p.estado) && !datos.devoluciones?.length && !facturaVigenteDe(datos.comprobantes)
    && (p.comanda_emitida_en ? puede("pedidos.gestionar") : puede("pos.vender") || puede("pedidos.gestionar"));
  const cierre = ACCION_CIERRE[p.modalidad];
  const facturaVigente = datos.comprobantes.find((c) => c.cod_doc === "01" && !["devuelto", "no_autorizado", "anulado_nc"].includes(c.estado));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3 -mt-2">
        <div>
          <p className="cifra text-[3rem]">#{p.numero}</p>
          <div className="flex flex-wrap gap-1.5 mt-2"><InsigniaCanal canal={p.canal} /><InsigniaModalidad modalidad={p.modalidad} mesa={p.mesa} /><InsigniaEstado estado={p.estado} /></div>
          <div className="flex flex-wrap gap-1.5 mt-1.5"><InsigniaPago estado={p.estado_pago} /><InsigniaFiscal estado={p.estado_fiscal} />{p.ingreso_manual && <Insignia tono="ambar">Ingreso manual</Insignia>}</div>
        </div>
        <div className="text-right">
          <p className="cifra text-[2rem]">{usd(p.total_centavos)}</p>
          {saldo > 0 && !externo && p.estado !== "cancelado" && <p className="text-brasa font-semibold num">Saldo {usd(saldo)}</p>}
          {aFavor > 0 && <p className="text-albahaca font-semibold num">A favor del cliente {usd(aFavor)}</p>}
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
                  {i.extras?.some((x) => !x.incluido) && <p className="text-[14px] text-carbon-2">+ {i.extras.filter((x) => !x.incluido).map((x) => x.nombre).join(", ")}</p>}
                  {i.notas && <p className="text-[14px] text-brasa">Nota: {i.notas}</p>}
                </div>
                <span className="num">{usd(i.total_centavos)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 text-[14px] grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 num">
            <dt className="text-oregano">Subtotal</dt><dd className="text-right">{usd(p.subtotal_centavos)}</dd>
            {Number(p.descuento_centavos) > 0 && <><dt className="text-oregano">Descuento</dt><dd className="text-right">{menos(p.descuento_centavos)}</dd></>}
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
          <HorasPedido creado={p.creado_en} preparacion={p.comanda_emitida_en} horno={p.horno_en} />
          {!p.comanda_emitida_en && <p className="text-oregano">Comanda sin emitir</p>}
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
          {["en_preparacion", "en_horno"].includes(p.estado) && puede("cocina.operar") && <Boton variante="listo" grande onClick={() => hacer("listo", {}, `Pedido #${p.numero} listo.`)}>Marcar listo</Boton>}
          {p.estado === "listo" && (puede("despacho.operar") || puede("pedidos.gestionar")) && (p.modalidad === "domicilio"
            ? <Boton variante="primario" grande onClick={() => setForma("despachar")}>{cierre.texto}</Boton>
            : <Boton variante="primario" grande onClick={() => hacer(cierre.accion, {}, "Pedido cerrado.")}>{cierre.texto}</Boton>)}
          {p.estado === "en_camino" && (puede("despacho.operar") || puede("pedidos.gestionar")) && <Boton variante="primario" grande onClick={() => setForma("entregar")}>Confirmar entrega</Boton>}
          {!externo && ["pendiente"].includes(p.estado_pago) && saldo > 0 && (p.canal === "mostrador" || p.estado !== "pendiente_pago") && puede("pos.vender") && <Boton variante="primario" grande onClick={() => setForma("cobrar")}>{p.canal === "mostrador" ? "Cobrar" : "Cobrar diferencia"} {usd(saldo)}</Boton>}
          {puedeEditar && <Boton variante="secundario" grande onClick={() => setForma("editar")}>Modificar pedido</Boton>}
          {aFavor > 0 && puede("caja.reembolsar") && <Boton variante="secundario" onClick={() => setForma("saldo")}>Devolver saldo a favor</Boton>}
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
        {p.estado === "finalizado" && datos.devolvible?.some((l) => l.disponible > 0) && puede("devoluciones.registrar") && <Boton variante="peligro" onClick={() => setForma("devolver")}>Registrar devolución</Boton>}
      </section>
      {aFavor > 0 && <Nota tono="brasa">El cambio dejó {usd(aFavor)} a favor del cliente. Devuélvelo desde caja o aplícalo cuando el cliente lo indique; queda registrado en el turno.</Nota>}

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
      {datos.versiones?.length > 0 && <Bloque titulo="Versiones del pedido">
        <ol className="text-[14px] flex flex-col gap-3">{datos.versiones.map((v) => (
          <li key={v.revision}>
            <p><span className="font-semibold">Versión {v.revision}</span> <span className="text-oregano num">· {fechaHora(v.en)} · {v.actor.replace(/^\w+:/, "")}</span>
              {v.revision > 1 && Number(v.diferencia_centavos) !== 0 && <span className={`num ml-2 font-semibold ${Number(v.diferencia_centavos) > 0 ? "text-brasa" : "text-albahaca"}`}>{Number(v.diferencia_centavos) > 0 ? "+" : "−"}{usd(Math.abs(Number(v.diferencia_centavos)))}</span>}</p>
            <p className="text-carbon-2">{v.motivo}</p>
            {v.cambios?.length > 0 && <ul className="mt-1">{v.cambios.map((c, k) => <li key={k}><span className="font-semibold">{c.tipo === "agregado" ? "+ Agregado" : c.tipo === "retirado" ? "− Retirado" : "~ Cambiado"}:</span> {c.descripcion}{c.antes && c.despues ? ` (${c.antes} → ${c.despues})` : ""}</li>)}</ul>}
          </li>))}</ol>
      </Bloque>}
      {datos.devoluciones?.length > 0 && <Bloque titulo="Devoluciones">
        <ul className="text-[14px] flex flex-col gap-2">{datos.devoluciones.map((d) => (
          <li key={d.numero}><span className="font-semibold">#{d.numero} {d.tipo}</span> <span className="num">{usd(d.valor_centavos)}</span> · reembolso <span className="num">{usd(d.reembolso_centavos)}</span>
            <span className="block text-carbon-2">{(d.lineas ?? []).map((l) => `${l.cantidad}× ${l.descripcion}`).join(", ")} · {d.motivo}</span>
            <span className="block text-oregano">{TRATAMIENTO[d.tratamiento_fiscal] ?? d.tratamiento_fiscal} · insumos: {d.destino_insumos === "recuperado" ? "recuperados" : "merma"} · {d.usuario} · {fechaHora(d.creado_en)}{d.sin_reembolso_motivo ? ` · ${d.sin_reembolso_motivo}` : ""}</span></li>))}</ul>
      </Bloque>}
      {datos.reembolsos?.length > 0 && <Bloque titulo="Reembolsos">
        <table className="tabla"><tbody>{datos.reembolsos.map((r, i) => <tr key={i}><td>{hora(r.en)}</td><td className="capitalize">{r.metodo}{r.referencia ? ` · ${r.referencia}` : ""}</td><td>{r.motivo}</td><td className="der">{menos(r.monto_centavos)}</td></tr>)}</tbody></table>
      </Bloque>}
      <Bloque titulo="Historial">
        <ol className="text-[14px] flex flex-col gap-1.5 border-l-2 border-linea pl-3">{datos.eventos.map((e, i) => <li key={i}><span className="num text-oregano">{hora(e.en)}</span> {e.detalle || e.tipo}{e.a && !e.detalle ? ` → ${e.a}` : ""} <span className="text-oregano">· {e.actor.replace(/^\w+:/, "")}</span></li>)}</ol>
      </Bloque>

      {forma === "editar" && <FormaEditar items={items as ItemCompleto[]} enCocina={Boolean(p.comanda_emitida_en)} alCerrar={() => setForma(null)} alGuardar={async (d) => {
        const r = await hacer("editar", d) as { diferencia_centavos?: number } | undefined;
        const dif = r?.diferencia_centavos ?? 0;
        avisar(dif > 0 ? `Pedido modificado: quedan ${usd(dif)} por cobrar.` : dif < 0 ? `Pedido modificado: ${usd(-dif)} a favor del cliente.` : "Pedido modificado.");
      }} />}
      {forma === "devolver" && datos.devolvible && <FormaDevolucion lineas={datos.devolvible} cobrado={datos.saldos.cobrado_neto_centavos} externo={externo} limite={puede("devoluciones.autorizar") ? null : limiteDev}
        alCerrar={() => setForma(null)} alEnviar={async (d) => { const r = await hacer("devolucion", d) as { numero?: number } | undefined; if (r?.numero) avisar(`Devolución #${r.numero} registrada.`); }} />}
      {forma === "saldo" && <FormaSaldo aFavor={aFavor} alCerrar={() => setForma(null)} alEnviar={(d) => hacer("reembolsar_saldo", d, "Saldo devuelto al cliente.")} />}
      {forma === "cobrar" && <FormaCobro saldo={saldo} alCerrar={() => setForma(null)} alCobrar={(d) => hacer("cobrar", d)} />}
      {forma === "verificar" && <FormaVerificar total={Number(p.total_centavos)} alCerrar={() => setForma(null)} alVerificar={(d) => hacer("verificar_transferencia", d, "Abono verificado. La comanda salió a cocina.")} alRechazar={(m) => hacer("rechazar_transferencia", { motivo: m }, "Aviso de transferencia rechazado.")} />}
      {forma === "factura" && <FormaFactura total={Number(p.total_centavos)}
        cliente={p.cliente_id ? { id: p.cliente_id, nombre: p.cliente_nombre ?? "", telefono: p.cliente_telefono, email: p.cliente_email, tipo_identificacion: p.cliente_tipo_identificacion, identificacion: p.cliente_identificacion, direccion: p.cliente_direccion ?? "" } : null}
        alCerrar={() => setForma(null)} alEmitir={async (c, guardar) => { const r = await hacer("factura", { comprador: c, guardar_cliente: guardar }); avisar(`Factura ${r?.envio?.estado === "autorizado_simulado" ? "firmada y aceptada por el simulador (sin validez tributaria)" : r?.envio?.estado === "autorizado" ? "autorizada por el SRI" : `en estado: ${COMPROBANTE[r?.envio?.estado ?? ""] ?? r?.envio?.estado}`}.`); }} />}
      {forma === "cancelar" && <FormaTexto titulo={`Cancelar pedido #${p.numero}`} etiqueta="Motivo de la cancelación" boton="Cancelar pedido" peligro
        aviso={p.comanda_emitida_en ? "La comanda ya salió: los insumos consumidos quedan registrados como merma." : "Se liberan los insumos reservados."} alCerrar={() => setForma(null)} alEnviar={(m) => hacer("cancelar", { motivo: m }, "Pedido cancelado.")} />}
      {forma === "rechazar" && <FormaTexto titulo="Rechazar pedido de plataforma" etiqueta="Motivo (se informa a la plataforma cuando la integración esté activa)" boton="Rechazar pedido" peligro alCerrar={() => setForma(null)} alEnviar={(m) => hacer("rechazar", { motivo: m }, "Pedido rechazado.")} />}
      {forma === "despachar" && <FormaTexto titulo={`Despachar #${p.numero}`} etiqueta={externo ? `Repartidor de ${CANAL[p.canal]} (nombre o código)` : "Repartidor"} boton="Entregar al repartidor" alCerrar={() => setForma(null)} alEnviar={(r) => hacer("despachar", { repartidor: r }, "Pedido en camino.")} />}
      {forma === "entregar" && <FormaTexto titulo={`Confirmar entrega #${p.numero}`} etiqueta="Evidencia de entrega (quién recibió, código o confirmación de la plataforma)" boton="Confirmar entrega" alCerrar={() => setForma(null)} alEnviar={(e) => hacer("confirmar_entrega", { evidencia: e }, "Entrega confirmada.")} />}
    </div>
  );
}

const facturaVigenteDe = (cs: Detalle["comprobantes"]) => cs.find((c) => c.cod_doc === "01" && !["devuelto", "no_autorizado", "anulado_nc"].includes(c.estado));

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
      {metodo === "efectivo" && recibido != null && <p className={`mt-3 cifra text-[1.6rem] ${cambio < 0 ? "text-pomodoro" : ""}`}>{cambio < 0 ? `Faltan ${usd(-cambio)}` : `Cambio ${usd(cambio)}`}</p>}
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

type TipoComprador = "consumidor_final" | "cedula" | "ruc" | "pasaporte";
function FormaFactura({ total, cliente, alCerrar, alEmitir }: { total: number; cliente: ClienteBuscado | null; alCerrar: () => void; alEmitir: (c: Record<string, unknown>, guardar: boolean) => Promise<unknown> }) {
  const limite = total > 5000;
  const conId = (c: ClienteBuscado | null) => Boolean(c?.identificacion && ["cedula", "ruc", "pasaporte"].includes(c.tipo_identificacion ?? ""));
  const [tipo, setTipo] = useState<TipoComprador>(conId(cliente) ? cliente!.tipo_identificacion as TipoComprador : limite ? "cedula" : "consumidor_final");
  const [identificacion, setId] = useState(conId(cliente) ? cliente!.identificacion! : ""), [razon, setRazon] = useState(conId(cliente) ? cliente!.nombre : "");
  const [direccion, setDir] = useState(conId(cliente) ? cliente!.direccion : ""), [email, setEmail] = useState(cliente?.email ?? "");
  const [busqueda, setBusqueda] = useState(""), [guardar, setGuardar] = useState(true);
  const usar = (c: ClienteBuscado) => {
    if (conId(c)) { setTipo(c.tipo_identificacion as TipoComprador); setId(c.identificacion!); } else if (tipo === "consumidor_final") setTipo("cedula");
    setRazon(c.nombre); setDir(c.direccion ?? ""); if (c.email) setEmail(c.email); setBusqueda("");
  };
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Emitir factura electrónica">
      <Nota>Entorno de pruebas: la factura se firma con un certificado ficticio y el SRI se simula. No tiene validez tributaria.</Nota>
      <div className="grid grid-cols-2 gap-3 mt-4">
        <div className="col-span-2"><BuscadorCliente etiqueta="Buscar cliente" texto={busqueda} alCambiarTexto={setBusqueda} alElegir={usar} placeholder="Cédula, RUC, nombre o teléfono" /></div>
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
        {tipo !== "consumidor_final" && <label className="col-span-2 flex items-center gap-2 text-[14px]"><input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} /> Guardar o actualizar este comprador en Clientes</label>}
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" onClick={() => alEmitir({ tipo, identificacion, razon_social: razon, direccion, email: email || undefined }, guardar)}>Emitir factura de {usd(total)}</Boton></div>
    </Dialogo>
  );
}

/** Tarjeta-ticket compacta para listas, colas y tableros. */
export function TicketPedido({ p, ahora, alAbrir, children }: { p: Record<string, unknown> & { id: string; numero: number; canal: string; modalidad: string; estado: string; mesa?: string | null; resumen?: string | null; tiempo?: Tiempo; total_centavos?: string; estado_pago?: string; impresion_problemas?: number; alerta?: boolean; nombre_cliente?: string | null; id_externo?: string | null; hora_pactada?: string | null; referencia_retiro?: string | null }; ahora: number; alAbrir?: () => void; children?: React.ReactNode }) {
  const tarde = p.tiempo?.retrasado || (p.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && (ahora - new Date(p.tiempo.desde).getTime()) / 60000 > p.tiempo.eta_max);
  return (
    <article className={`ticket p-3 pt-4 flex flex-col gap-2 ${tarde ? "ring-2 ring-pomodoro" : ""}`} aria-label={`Pedido ${p.numero}`}>
      <div className="flex items-start justify-between gap-2">
        <button onClick={alAbrir} className="cifra text-[2rem] hover:underline text-left" aria-label={`Abrir pedido ${p.numero}`}>#{p.numero}</button>
        <div className="flex flex-wrap justify-end gap-1"><InsigniaCanal canal={p.canal} /><InsigniaModalidad modalidad={p.modalidad} mesa={p.mesa} /></div>
      </div>
      {p.resumen && <p className="text-[15px] leading-snug">{p.resumen}</p>}
      {(p.hora_pactada || p.referencia_retiro || p.id_externo) && <p className="text-[13px] text-carbon-2">{[p.hora_pactada && `Para las ${hora(p.hora_pactada)}`, p.referencia_retiro && `Retira ${p.referencia_retiro}`, p.id_externo && `${CANAL[p.canal]} ${p.id_externo}`].filter(Boolean).join(" · ")}</p>}
      <HorasPedido creado={p.creado_en as string | null} preparacion={p.comanda_emitida_en as string | null} horno={p.horno_en as string | null} />
      {p.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && <div><Cronometro tiempo={p.tiempo} ahora={ahora} /><BarraCalor tiempo={p.tiempo} ahora={ahora} /></div>}
      <div className="flex flex-wrap gap-1"><InsigniaEstado estado={p.estado} />{p.estado_pago && <InsigniaPago estado={p.estado_pago} />}
        {(p.impresion_problemas ?? 0) > 0 && <Insignia tono="pomodoro">Impresión con error</Insignia>}{p.alerta && <Insignia tono="pomodoro">Revisar</Insignia>}</div>
      {children}
    </article>
  );
}

export { MODALIDAD };

// ───────────── AHP-004: modificación controlada, devoluciones y saldo a favor ─────────────
type Catalogo = { productos: { id: string; nombre: string; usa_masa: boolean; admite_extras: boolean; activo: boolean; ingredientes_incluidos?: number; variantes: { tamano_id: string | null; tamano: string; precio_centavos: number }[] }[];
  masas: { id: string; nombre: string; activa: boolean }[]; extras: { id: string; nombre: string; activo: boolean }[] };
type LineaEd = { clave: string; item_id: string | null; producto_id: string; tamano_id: string | null; masa_id: string | null; extras: string[]; incluidos: string[]; cantidad: number; notas: string; descripcion: string; admite_extras: boolean };

function FormaEditar({ items, enCocina, alCerrar, alGuardar }: { items: ItemCompleto[]; enCocina: boolean; alCerrar: () => void; alGuardar: (d: Record<string, unknown>) => Promise<unknown> }) {
  const cat = useDatos<Catalogo>("/api/catalogo").datos;
  const [lineas, setLineas] = useState<LineaEd[]>(() => items.map((i) => ({ clave: i.id, item_id: i.id, producto_id: i.producto_id, tamano_id: i.tamano_id, masa_id: i.masa_id,
    extras: (i.extras ?? []).filter((e) => !e.incluido).map((e) => e.extra_id), incluidos: (i.extras ?? []).filter((e) => e.incluido).map((e) => e.extra_id), cantidad: i.cantidad, notas: i.notas ?? "", descripcion: i.descripcion, admite_extras: (i.extras ?? []).length > 0 })));
  const [nuevo, setNuevo] = useState(""), [motivo, setMotivo] = useState(""), [destino, setDestino] = useState<"merma" | "recuperar">("merma");
  const cambia = (k: string, f: (l: LineaEd) => LineaEd) => setLineas((ls) => ls.map((l) => (l.clave === k ? f(l) : l)));
  const agregar = () => {
    const [pid, tid] = nuevo.split("|");
    const p = cat?.productos.find((x) => x.id === pid);
    if (!p) return;
    const v = p.variantes.find((x) => (x.tamano_id ?? "") === tid);
    setLineas((ls) => [...ls, { clave: claveUnica(), item_id: null, producto_id: p.id, tamano_id: v?.tamano_id ?? null, masa_id: p.usa_masa ? cat!.masas.find((m) => m.activa)?.id ?? null : null,
      extras: [], incluidos: [], cantidad: 1, notas: "", descripcion: `${p.nombre}${v && v.tamano_id ? ` ${v.tamano}` : ""}`, admite_extras: p.admite_extras }]);
    setNuevo("");
  };
  const admite = (l: LineaEd) => l.admite_extras || Boolean(cat?.productos.find((p) => p.id === l.producto_id)?.admite_extras);
  const quedan = lineas.filter((l) => l.cantidad > 0);
  const retira = lineas.some((l) => l.item_id && l.cantidad < (items.find((i) => i.id === l.item_id)?.cantidad ?? 0));
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Modificar pedido" ancho="max-w-2xl">
      {enCocina && <Nota tono="brasa">La comanda ya está en cocina: el cambio sale como aviso en la pantalla y en la impresora de cocina, y el pedido no se puede marcar listo hasta que cocina lo confirme.</Nota>}
      <ul className="flex flex-col divide-y divide-harina-2 mt-3" aria-label="Líneas del pedido">
        {lineas.map((l) => (
          <li key={l.clave} className={`py-3 flex flex-col gap-2 ${l.cantidad === 0 ? "opacity-60" : ""}`}>
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">{l.descripcion}{!l.item_id && <Insignia tono="ambar" className="ml-2">Nuevo</Insignia>}{l.cantidad === 0 && <span className="ml-2 text-pomodoro text-[14px]">Se retira</span>}</p>
              <div className="flex items-center gap-1" role="group" aria-label={`Cantidad de ${l.descripcion}`}>
                <Boton variante="secundario" aria-label="Quitar una" onClick={() => cambia(l.clave, (x) => ({ ...x, cantidad: Math.max(0, x.cantidad - 1) }))}>−</Boton>
                <span className="num font-bold w-8 text-center" aria-live="polite">{l.cantidad}</span>
                <Boton variante="secundario" aria-label="Agregar una" onClick={() => cambia(l.clave, (x) => ({ ...x, cantidad: Math.min(30, x.cantidad + 1) }))}>+</Boton>
              </div>
            </div>
            {l.cantidad > 0 && cat && (() => { const n = cat.productos.find((p) => p.id === l.producto_id)?.ingredientes_incluidos ?? 0; return n > 0 && (
              <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[14px]"><legend className="font-semibold w-full">Incluidos: elige {n} ({l.incluidos.length} de {n})</legend>
                {cat.extras.filter((e) => e.activo || l.incluidos.includes(e.id)).map((e) => { const on = l.incluidos.includes(e.id); return <label key={e.id} className="flex items-center gap-1.5"><input type="checkbox" className="size-4" checked={on} disabled={!on && l.incluidos.length >= n}
                  onChange={(ev) => cambia(l.clave, (x) => ({ ...x, incluidos: ev.target.checked ? [...x.incluidos, e.id] : x.incluidos.filter((y) => y !== e.id) }))} />{e.nombre}</label>; })}
              </fieldset>); })()}
            {l.cantidad > 0 && admite(l) && cat && <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[14px]"><legend className="sr-only">Ingredientes adicionales</legend>
              {cat.extras.filter((e) => e.activo || l.extras.includes(e.id)).map((e) => <label key={e.id} className="flex items-center gap-1.5"><input type="checkbox" className="size-4" checked={l.extras.includes(e.id)}
                onChange={(ev) => cambia(l.clave, (x) => ({ ...x, extras: ev.target.checked ? [...x.extras, e.id] : x.extras.filter((y) => y !== e.id) }))} />{e.nombre}</label>)}
            </fieldset>}
            {l.cantidad > 0 && <input className="entrada text-[14px]" aria-label={`Nota para ${l.descripcion}`} placeholder="Nota para cocina (opcional)" value={l.notas} maxLength={120} onChange={(e) => cambia(l.clave, (x) => ({ ...x, notas: e.target.value }))} />}
          </li>
        ))}
      </ul>
      <div className="flex gap-2 items-end mt-3">
        <Campo etiqueta="Agregar producto" className="flex-1">{(id) => <select id={id} className="entrada" value={nuevo} onChange={(e) => setNuevo(e.target.value)}>
          <option value="">Selecciona</option>
          {cat?.productos.filter((p) => p.activo).flatMap((p) => p.variantes.map((v) => <option key={`${p.id}|${v.tamano_id ?? ""}`} value={`${p.id}|${v.tamano_id ?? ""}`}>{p.nombre}{v.tamano_id ? ` ${v.tamano}` : ""} · {usd(v.precio_centavos)}</option>))}
        </select>}</Campo>
        <Boton variante="secundario" disabled={!nuevo} onClick={agregar}>Agregar</Boton>
      </div>
      {enCocina && retira && <Campo etiqueta="Lo que ya se preparó y se retira" className="mt-3">{(id) => <select id={id} className="entrada" value={destino} onChange={(e) => setDestino(e.target.value as typeof destino)}>
        <option value="merma">Se desecha: queda como merma</option><option value="recuperar">Se recupera intacto (requiere permiso de inventario)</option></select>}</Campo>}
      <Campo etiqueta="Motivo del cambio" className="mt-3">{(id) => <textarea id={id} className="entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ej.: el cliente cambió de tamaño por teléfono" />}</Campo>
      <p className="text-[14px] text-oregano mt-2">El total, los descuentos y el IVA se recalculan en el servidor. Si sube, queda saldo por cobrar; si baja, saldo a favor del cliente. El pedido original queda guardado en el historial de versiones.</p>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" grande disabled={motivo.trim().length < 3 || quedan.length === 0} onClick={() => alGuardar({
          items: quedan.map((l) => ({ item_id: l.item_id, producto_id: l.producto_id, tamano_id: l.tamano_id, masa_id: l.masa_id, extras: l.extras, incluidos: l.incluidos, cantidad: l.cantidad, notas: l.notas.trim() })),
          motivo: motivo.trim(), destino_retirados: destino })}>Guardar cambio</Boton></div>
    </Dialogo>
  );
}

type Devolvible = { item_id: string; descripcion: string; cantidad: number; disponible: number; neto_centavos: number };
function FormaDevolucion({ lineas, cobrado, externo, limite, alCerrar, alEnviar }: { lineas: Devolvible[]; cobrado: number; externo: boolean; limite: number | null; alCerrar: () => void; alEnviar: (d: Record<string, unknown>) => Promise<unknown> }) {
  const [cant, setCant] = useState<Record<string, number>>({});
  const [motivo, setMotivo] = useState(""), [destino, setDestino] = useState<"merma" | "recuperado">("merma");
  const [metodo, setMetodo] = useState<"efectivo" | "transferencia" | "tarjeta">("efectivo"), [ref, setRef] = useState(""), [sinMotivo, setSinMotivo] = useState("");
  const [clave] = useState(claveUnica);
  const valor = lineas.reduce((s, l) => s + Math.round((l.neto_centavos * (cant[l.item_id] ?? 0)) / l.cantidad), 0);
  const [monto, setMonto] = useState<number | null>(null);
  const reembolso = externo ? 0 : monto ?? Math.min(valor, cobrado);
  const elegidas = lineas.filter((l) => (cant[l.item_id] ?? 0) > 0);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Registrar devolución" ancho="max-w-2xl">
      <Nota>Una devolución no regresa ingredientes al inventario: lo preparado queda como merma. Solo un producto intacto verificado (p. ej. una bebida sellada) puede reingresar.</Nota>
      <ul className="flex flex-col divide-y divide-harina-2 mt-3" aria-label="Productos a devolver">
        {lineas.map((l) => (
          <li key={l.item_id} className="py-2 flex items-center justify-between gap-3">
            <span>{l.descripcion} <span className="text-oregano text-[14px]">({l.disponible} de {l.cantidad} disponibles · {usd(Math.round(l.neto_centavos / l.cantidad))} c/u)</span></span>
            <input type="number" min={0} max={l.disponible} disabled={!l.disponible} aria-label={`Unidades devueltas de ${l.descripcion}`} className="entrada num w-20"
              value={cant[l.item_id] ?? 0} onChange={(e) => { setMonto(null); setCant({ ...cant, [l.item_id]: Math.max(0, Math.min(l.disponible, Math.floor(Number(e.target.value) || 0))) }); }} />
          </li>))}
      </ul>
      <p className="mt-2 font-semibold num">Valor devuelto: {usd(valor)}</p>
      {limite != null && valor > limite && <p className="text-[14px] text-brasa">Este monto supera lo que caja puede autorizar: lo registra administración o la propietaria.</p>}
      <Campo etiqueta="Motivo" className="mt-3">{(id) => <textarea id={id} className="entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Ej.: pizza llegó fría" />}</Campo>
      <Campo etiqueta="Destino de los insumos" className="mt-3">{(id) => <select id={id} className="entrada" value={destino} onChange={(e) => setDestino(e.target.value as typeof destino)}>
        <option value="merma">Merma: se desecha</option><option value="recuperado">Recuperado intacto (requiere permiso de inventario)</option></select>}</Campo>
      {externo ? <Nota tono="brasa">Pedido de plataforma: el reembolso al cliente lo hace la plataforma y se refleja en su liquidación.</Nota> : <>
        <h4 className="font-semibold mt-4 mb-2">Reembolso al cliente</h4>
        <div role="radiogroup" aria-label="Forma de reembolso" className="grid grid-cols-3 gap-2 mb-3">
          {(["efectivo", "tarjeta", "transferencia"] as const).map((m) => <button key={m} role="radio" aria-checked={metodo === m} onClick={() => setMetodo(m)} className={`min-h-12 rounded-lg border font-semibold capitalize ${metodo === m ? "bg-albahaca text-white border-albahaca" : "bg-papel border-linea"}`}>{m}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Monto a reembolsar (USD)" ayuda={`Máximo ${usd(Math.min(valor, cobrado))}: lo cobrado y no devuelto.`}>{(id) => <EntradaDolares id={id} centavos={reembolso} alCambiar={setMonto} />}</Campo>
          {metodo !== "efectivo" && <Campo etiqueta="Referencia (transferencia o anulación)">{(id) => <input id={id} className="entrada num" value={ref} onChange={(e) => setRef(e.target.value)} />}</Campo>}
        </div>
        {reembolso < valor && <Campo etiqueta="Por qué se reembolsa menos" className="mt-3">{(id) => <input id={id} className="entrada" value={sinMotivo} onChange={(e) => setSinMotivo(e.target.value)} maxLength={200} placeholder="Ej.: se repuso la pizza" />}</Campo>}
      </>}
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="peligro" grande disabled={!elegidas.length || motivo.trim().length < 5 || reembolso > Math.min(valor, cobrado)} onClick={() => alEnviar({
          lineas: elegidas.map((l) => ({ item_id: l.item_id, cantidad: cant[l.item_id] })), motivo: motivo.trim(), destino_insumos: destino,
          reembolso: reembolso > 0 ? { metodo, monto_centavos: reembolso, referencia: ref.trim() || null } : null, sin_reembolso_motivo: sinMotivo.trim() || null, clave_idempotencia: clave })}>Registrar devolución</Boton></div>
    </Dialogo>
  );
}

function FormaSaldo({ aFavor, alCerrar, alEnviar }: { aFavor: number; alCerrar: () => void; alEnviar: (d: Record<string, unknown>) => Promise<unknown> }) {
  const [metodo, setMetodo] = useState<"efectivo" | "transferencia" | "tarjeta">("efectivo"), [ref, setRef] = useState(""), [monto, setMonto] = useState<number | null>(aFavor);
  const [clave] = useState(claveUnica);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={`Devolver saldo a favor ${usd(aFavor)}`}>
      <div role="radiogroup" aria-label="Forma de devolución" className="grid grid-cols-3 gap-2 mb-3">
        {(["efectivo", "tarjeta", "transferencia"] as const).map((m) => <button key={m} role="radio" aria-checked={metodo === m} onClick={() => setMetodo(m)} className={`min-h-12 rounded-lg border font-semibold capitalize ${metodo === m ? "bg-albahaca text-white border-albahaca" : "bg-papel border-linea"}`}>{m}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Monto (USD)">{(id) => <EntradaDolares id={id} centavos={monto} alCambiar={setMonto} />}</Campo>
        {metodo !== "efectivo" && <Campo etiqueta="Referencia">{(id) => <input id={id} className="entrada num" value={ref} onChange={(e) => setRef(e.target.value)} />}</Campo>}
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="primario" disabled={!monto || monto > aFavor} onClick={() => alEnviar({ metodo, monto_centavos: monto, referencia: ref.trim() || null, clave_idempotencia: clave })}>Devolver {usd(monto ?? 0)}</Boton></div>
    </Dialogo>
  );
}
