"use client";
import { useState } from "react";
import { useDatos } from "@/lib/cliente";
import { CIERRE, hora, fecha, usd } from "@/lib/etiquetas";
import { Cargando, Encabezado, ErrorCarga, InsigniaCanal, InsigniaEstado, InsigniaFiscal, InsigniaModalidad, InsigniaPago, Pestanas, Vacio } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";
import { ColaPedidos, Filtros, type FilaPedido } from "@/components/cola";

export function Pedidos() {
  const [vista, setVista] = useState<"activos" | "hoy" | "todos">("activos");
  const [abierto, setAbierto] = useState<string | null>(null);
  return (
    <div>
      <Encabezado titulo="Pedidos" descripcion="Todos los canales en una sola cola. Ningún pedido se borra: los cancelados quedan con su motivo." />
      <Pestanas etiqueta="Vista" valor={vista} alCambiar={setVista} opciones={[{ valor: "activos", texto: "En curso" }, { valor: "hoy", texto: "Hoy" }, { valor: "todos", texto: "Historial" }]} />
      {vista === "activos" ? <ColaPedidos alAbrir={setAbierto} /> : <Tabla vista={vista} alAbrir={setAbierto} />}
      <DetallePedido id={abierto} alCerrar={() => setAbierto(null)} />
    </div>
  );
}

function Tabla({ vista, alAbrir }: { vista: string; alAbrir: (id: string) => void }) {
  const [canal, setCanal] = useState(""), [modalidad, setModalidad] = useState(""), [estado, setEstado] = useState(""), [buscar, setBuscar] = useState("");
  const qs = new URLSearchParams({ vista, ...(canal && { canal }), ...(modalidad && { modalidad }), ...(estado && { estado }), ...(buscar && { buscar }) });
  const { datos, error, recargar } = useDatos<{ pedidos: FilaPedido[] }>(`/api/pedidos?${qs}`, { vivo: true });
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <Filtros canal={canal} setCanal={setCanal} modalidad={modalidad} setModalidad={setModalidad} estado={estado} setEstado={setEstado} />
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-carbon-2 mb-4" htmlFor="f-num">Número
          <input id="f-num" inputMode="numeric" className="entrada min-h-10 py-1 w-28 font-normal" value={buscar} onChange={(e) => setBuscar(e.target.value.replace(/\D/g, ""))} /></label>
      </div>
      {error && !datos ? <ErrorCarga error={error} reintentar={recargar} /> : !datos ? <Cargando /> : !datos.pedidos.length ? <Vacio titulo="Sin pedidos para estos filtros" /> : (
        <div className="bg-papel rounded-xl border border-linea overflow-x-auto">
          <table className="tabla">
            <thead><tr><th>#</th><th>Fecha</th><th>Canal</th><th>Modalidad</th><th>Estado</th><th>Pago</th><th>Comprobante</th><th>Cierre</th><th className="der">Total</th></tr></thead>
            <tbody>{datos.pedidos.map((p) => (
              <tr key={p.id} className="hover:bg-harina/60">
                <td><button className="num font-bold underline-offset-2 hover:underline min-h-8" onClick={() => alAbrir(p.id)}>#{p.numero}</button></td>
                <td className="whitespace-nowrap num">{vista === "hoy" ? hora(p.creado_en) : `${fecha(p.creado_en)} ${hora(p.creado_en)}`}</td>
                <td><InsigniaCanal canal={p.canal} /></td><td><InsigniaModalidad modalidad={p.modalidad} mesa={p.mesa} /></td>
                <td><InsigniaEstado estado={p.estado} /></td><td><InsigniaPago estado={p.estado_pago} /></td><td><InsigniaFiscal estado={p.estado_fiscal} /></td>
                <td className="text-[13px]">{p.cierre ? CIERRE[p.cierre] : "—"}</td><td className="der">{usd(p.total_centavos)}</td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
