"use client";
// Facturación electrónica propia (SRI, esquema offline). En esta fase: certificado de prueba ficticio, SRI simulado,
// producción bloqueada. Precuenta y ticket interno nunca sustituyen un comprobante obligatorio.
import { useEffect, useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { CANAL, COMPROBANTE, fecha, fechaHora, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, ErrorCarga, Insignia, InsigniaFiscal, Nota, Panel, Pestanas, Vacio, useAvisos } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";
import { usePuede } from "@/components/marco";

type Comp = { id: string; cod_doc: string; estab: string; pto_emi: string; secuencial: string; clave_acceso: string; fecha_emision: string; estado: string; importe_total_centavos: string; simulado: boolean; certificado_prueba: boolean; numero_autorizacion: string | null; comprador: string; identificacion: string; mensajes: { mensaje?: string; identificador?: string }[]; intentos: number; pedido: number | null };
type Fiscal = { ruc: string; razon_social: string; nombre_comercial: string; dir_matriz: string; dir_establecimiento: string; estab: string; pto_emi: string; ambiente: "1" | "2"; regimen: string; obligado_contabilidad: string; demo: boolean } & Record<string, unknown>;
type Datos = { comprobantes: Comp[]; pendientes: { id: string; numero: number; canal: string; total_centavos: string; estado_fiscal: string; creado_en: string }[]; config: Fiscal | null; simulacion: string; produccion_permitida: boolean; transmision_real: boolean };
const SIM: Record<string, string> = { autoriza: "El SRI autoriza", rechaza: "El SRI no autoriza", devuelve: "El SRI devuelve el comprobante", sin_conexion: "Sin conexión con el SRI" };

export function Facturacion() {
  const { datos, error, recargar } = useDatos<Datos>("/api/facturacion", { vivo: true });
  const [vista, setVista] = useState<"comprobantes" | "pendientes" | "configuracion">("comprobantes");
  const [pedido, setPedido] = useState<string | null>(null);
  const [nc, setNc] = useState<Comp | null>(null);
  const puede = usePuede();
  const avisar = useAvisos();
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  return (
    <div>
      <Encabezado titulo="Facturación electrónica" descripcion="Facturas y notas de crédito firmadas por el propio sistema. Persona natural, régimen general, no obligada a llevar contabilidad." />
      <div className="mb-5 flex flex-col gap-2">
        <Nota tono="brasa">Entorno de pruebas: emisor ficticio, certificado de prueba y SRI simulado. Ningún documento de esta pantalla tiene validez tributaria ni se envió al SRI.</Nota>
        {datos.pendientes.length > 0 && <Nota>{datos.pendientes.length} ventas cobradas siguen sin comprobante autorizado. Toda venta debe facturarse según la normativa; el ticket interno no la reemplaza.</Nota>}
      </div>
      <Pestanas etiqueta="Sección" valor={vista} alCambiar={setVista} opciones={[{ valor: "comprobantes", texto: "Comprobantes", cuenta: datos.comprobantes.length }, { valor: "pendientes", texto: "Ventas sin comprobante", cuenta: datos.pendientes.length }, { valor: "configuracion", texto: "Emisor y SRI" }]} />
      {vista === "comprobantes" && <Panel sinRelleno>{!datos.comprobantes.length ? <Vacio titulo="Aún no hay comprobantes" texto="Se emiten desde la ficha de cada pedido cobrado." /> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
        <thead><tr><th>Documento</th><th>Fecha</th><th>Comprador</th><th>Pedido</th><th>Estado</th><th className="der">Total</th><th></th></tr></thead>
        <tbody>{datos.comprobantes.map((c) => (
          <tr key={c.id}>
            <td><span className="font-semibold">{c.cod_doc === "01" ? "Factura" : "Nota de crédito"}</span><span className="block num text-[13px]">{c.estab}-{c.pto_emi}-{String(c.secuencial).padStart(9, "0")}</span></td>
            <td className="num">{fecha(c.fecha_emision.slice(0, 10) + "T12:00:00")}</td><td>{c.comprador}<span className="block num text-[12px] text-oregano">{c.identificacion}</span></td>
            <td className="num">{c.pedido ? `#${c.pedido}` : "—"}</td>
            <td><Insignia tono={c.estado === "autorizado" ? "albahaca" : ["devuelto", "no_autorizado", "error_envio"].includes(c.estado) ? "pomodoro" : "ambar"}>{COMPROBANTE[c.estado]}</Insignia>{(c.simulado || c.certificado_prueba) && <span className="block text-[12px] text-oregano">Simulado</span>}
              {c.mensajes?.length > 0 && c.estado !== "autorizado" && <span className="block text-[12px] text-pomodoro max-w-56">{c.mensajes.map((m) => m.mensaje).join(" · ")}</span>}</td>
            <td className="der">{usd(c.importe_total_centavos)}</td>
            <td><div className="flex flex-wrap gap-1.5 justify-end">
              <a className="inline-flex items-center min-h-11 px-3 rounded-lg hover:bg-harina-2 underline" href={`/api/facturacion/${c.id}/ride`} target="_blank" rel="noopener">RIDE</a>
              <a className="inline-flex items-center min-h-11 px-3 rounded-lg hover:bg-harina-2 underline" href={`/api/facturacion/${c.id}/xml`}>XML</a>
              {["firmado", "enviado", "recibido", "en_proceso", "error_envio"].includes(c.estado) && puede("facturacion.emitir") && <Boton onClick={async () => { const r = await api<{ estado: string }>("/api/facturacion", { accion: "transmitir", id: c.id }); avisar(`Estado: ${COMPROBANTE[r.estado] ?? r.estado}.`); await recargar(); }}>Consultar o reenviar</Boton>}
              {c.cod_doc === "01" && ["autorizado", "autorizado_simulado"].includes(c.estado) && c.identificacion !== "9999999999999" && puede("facturacion.emitir") && <Boton variante="peligro" onClick={() => setNc(c)}>Nota de crédito</Boton>}
            </div></td>
          </tr>))}</tbody></table></div>}</Panel>}
      {vista === "pendientes" && <Panel sinRelleno>{!datos.pendientes.length ? <Vacio titulo="Todas las ventas cobradas tienen comprobante" /> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
        <thead><tr><th>Pedido</th><th>Fecha</th><th>Canal</th><th>Estado fiscal</th><th className="der">Total</th><th></th></tr></thead>
        <tbody>{datos.pendientes.map((p) => <tr key={p.id}><td className="num font-bold">#{p.numero}</td><td className="num">{fechaHora(p.creado_en)}</td><td>{CANAL[p.canal]}</td><td><InsigniaFiscal estado={p.estado_fiscal} /></td><td className="der">{usd(p.total_centavos)}</td>
          <td className="text-right"><Boton onClick={() => setPedido(p.id)}>Abrir y facturar</Boton></td></tr>)}</tbody></table></div>}</Panel>}
      {vista === "configuracion" && <ConfigFiscal datos={datos} recargar={recargar} />}
      <DetallePedido id={pedido} alCerrar={() => { setPedido(null); void recargar(); }} />
      {nc && <FormaNc c={nc} alCerrar={() => setNc(null)} alListo={async () => { setNc(null); await recargar(); }} />}
    </div>
  );
}

function FormaNc({ c, alCerrar, alListo }: { c: Comp; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [motivo, setMotivo] = useState("");
  const avisar = useAvisos();
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Nota de crédito total">
      <p className="mb-3">Anula la factura <span className="num">{c.estab}-{c.pto_emi}-{String(c.secuencial).padStart(9, "0")}</span> por {usd(c.importe_total_centavos)}. La factura no se borra.</p>
      <Campo etiqueta="Motivo">{(id) => <input id={id} className="entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton>
        <Boton variante="peligro" disabled={motivo.trim().length < 4} onClick={async () => { const r = await api<{ envio: { estado: string } }>("/api/facturacion", { accion: "nota_credito", id: c.id, motivo }); avisar(`Nota de crédito: ${COMPROBANTE[r.envio.estado] ?? r.envio.estado}.`); await alListo(); }}>Emitir nota de crédito</Boton></div>
    </Dialogo>
  );
}

function ConfigFiscal({ datos, recargar }: { datos: Datos; recargar: () => Promise<void> }) {
  const puede = usePuede();
  const [c, setC] = useState<Fiscal | null>(datos.config);
  useEffect(() => setC(datos.config), [datos.config]);
  const avisar = useAvisos();
  const editable = puede("facturacion.configurar");
  const campo = (k: keyof Fiscal, t: string) => <Campo etiqueta={t}>{(id) => <input id={id} disabled={!editable} className="entrada" value={String(c?.[k] ?? "")} onChange={(e) => setC({ ...c!, [k]: e.target.value })} />}</Campo>;
  return (
    <div className="grid lg:grid-cols-[1.4fr_1fr] gap-5">
      <Panel titulo="Datos del emisor" acciones={editable && <Boton variante="primario" exito="Datos tributarios guardados." onClick={async () => { await api("/api/facturacion", { accion: "config", config: c }); await recargar(); }}>Guardar</Boton>}>
        {c?.demo && <div className="mb-3"><Nota tono="brasa">Emisor ficticio (RUC 0000000000001). Antes de facturar de verdad se verifican los datos del RUC de la propietaria con el SRI.</Nota></div>}
        {c && <div className="grid grid-cols-2 gap-3">
          {campo("ruc", "RUC")}{campo("razon_social", "Razón social")}{campo("nombre_comercial", "Nombre comercial")}{campo("dir_matriz", "Dirección matriz")}{campo("dir_establecimiento", "Dirección del local")}
          <div className="grid grid-cols-2 gap-3">{campo("estab", "Establecimiento")}{campo("pto_emi", "Punto de emisión")}</div>
          <Campo etiqueta="Ambiente">{(id) => <select id={id} disabled={!editable} className="entrada" value={c.ambiente} onChange={(e) => setC({ ...c, ambiente: e.target.value as "1" | "2" })}><option value="1">Pruebas</option><option value="2" disabled={!datos.produccion_permitida}>Producción (bloqueado)</option></select>}</Campo>
          <Campo etiqueta="Régimen">{(id) => <input id={id} disabled className="entrada" value="General · persona natural · no obligada a llevar contabilidad" />}</Campo>
        </div>}
      </Panel>
      <div className="flex flex-col gap-5">
        <Panel titulo="Conexión con el SRI">
          <ul className="text-[15px] flex flex-col gap-1.5">
            <li>Producción: <strong>{datos.produccion_permitida ? "permitida" : "bloqueada"}</strong></li>
            <li>Transmisión real: <strong>{datos.transmision_real ? "activa" : "desactivada (simulador local)"}</strong></li>
            <li>Certificado: <strong>de prueba, generado en memoria</strong></li>
          </ul>
        </Panel>
        <Panel titulo="Respuesta simulada del SRI">
          <p className="text-[14px] text-oregano mb-2">Sirve para probar qué hace caja ante cada respuesta.</p>
          <div className="flex flex-col gap-1.5">{Object.entries(SIM).map(([k, t]) => <button key={k} disabled={!editable} aria-pressed={datos.simulacion === k} onClick={async () => { await api("/api/facturacion", { accion: "simulacion", modo: k }); avisar(`Simulación: ${t.toLowerCase()}.`); await recargar(); }}
            className={`text-left rounded-lg px-3 min-h-11 border ${datos.simulacion === k ? "bg-carbon text-papel border-carbon" : "border-linea bg-papel"} disabled:opacity-60`}>{t}</button>)}</div>
        </Panel>
      </div>
    </div>
  );
}
