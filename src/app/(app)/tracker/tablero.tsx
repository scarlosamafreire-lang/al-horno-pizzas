"use client";
// Tablero del Tracker: el recorrido de cada pedido activo, etapa por etapa, con la misma fuente que caja y cocina.
import { useState } from "react";
import { useDatos, useAhora } from "@/lib/cliente";
import { CIERRE, MODALIDAD, hora } from "@/lib/etiquetas";
import { Cargando, Cronometro, Encabezado, ErrorCarga, InsigniaCanal, Vacio } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";
import { Filtros, type FilaPedido } from "@/components/cola";

const ETAPAS = [
  { clave: "entrada", titulo: "Recibido", estados: ["recibido", "pendiente_pago", "confirmado"] },
  { clave: "prep", titulo: "Preparación", estados: ["en_preparacion"] },
  { clave: "horno", titulo: "Horno", estados: ["en_horno"] },
  { clave: "listo", titulo: "Listo", estados: ["listo"] },
  { clave: "camino", titulo: "En camino", estados: ["en_camino"] },
];

export function TableroTracker() {
  const [canal, setCanal] = useState(""), [modalidad, setModalidad] = useState("");
  const qs = new URLSearchParams({ vista: "hoy", ...(canal && { canal }), ...(modalidad && { modalidad }) });
  const { datos, error, recargar } = useDatos<{ pedidos: FilaPedido[] }>(`/api/pedidos?${qs}`, { vivo: true, intervalo: 20000 });
  const ahora = useAhora();
  const [abierto, setAbierto] = useState<string | null>(null);
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const finalizados = datos.pedidos.filter((p) => p.estado === "finalizado").slice(0, 12);
  const activos = datos.pedidos.filter((p) => !["finalizado", "cancelado"].includes(p.estado));
  return (
    <div>
      <Encabezado titulo="Tracker" descripcion="El recorrido de los pedidos de hoy. El cliente ve lo mismo en su enlace privado, sin datos personales." />
      <Filtros canal={canal} setCanal={setCanal} modalidad={modalidad} setModalidad={setModalidad} />
      {activos.length === 0 && finalizados.length === 0 ? <Vacio titulo="Sin pedidos hoy" /> : (
        <div className="overflow-x-auto -mx-4 px-4 pb-2">
          <div className="grid grid-cols-[repeat(6,minmax(190px,1fr))] gap-3 min-w-[1180px]">
            {ETAPAS.map((e, i) => {
              const ps = activos.filter((p) => e.estados.includes(p.estado));
              return (
                <section key={e.clave} className="rounded-xl bg-harina-2/70 p-2" aria-label={e.titulo}>
                  <h2 className="flex items-center gap-2 px-1 pb-2 font-semibold"><span className="num size-6 rounded-full bg-carbon text-papel text-[13px] grid place-items-center">{i + 1}</span>{e.titulo}<span className="num text-oregano ml-auto">{ps.length}</span></h2>
                  <ul className="flex flex-col gap-2">{ps.map((p) => <Tarjeta key={p.id} p={p} ahora={ahora} alAbrir={() => setAbierto(p.id)} />)}</ul>
                </section>
              );
            })}
            <section className="rounded-xl bg-albahaca-claro/70 p-2" aria-label="Cerrados hoy">
              <h2 className="flex items-center gap-2 px-1 pb-2 font-semibold"><span className="num size-6 rounded-full bg-albahaca text-papel text-[13px] grid place-items-center">✓</span>Cerrados<span className="num text-oregano ml-auto">{finalizados.length}</span></h2>
              <ul className="flex flex-col gap-2">{finalizados.map((p) => (
                <li key={p.id}><button onClick={() => setAbierto(p.id)} className="w-full text-left rounded-lg bg-papel p-2 text-[14px]"><span className="num font-bold">#{p.numero}</span> · {p.cierre ? CIERRE[p.cierre] : "Finalizado"}</button></li>))}</ul>
            </section>
          </div>
        </div>
      )}
      <DetallePedido id={abierto} alCerrar={() => setAbierto(null)} />
    </div>
  );
}

function Tarjeta({ p, ahora, alAbrir }: { p: FilaPedido; ahora: number; alAbrir: () => void }) {
  const tarde = p.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && (ahora - new Date(p.tiempo.desde).getTime()) / 60000 > p.tiempo.eta_max;
  return (
    <li>
      <button onClick={alAbrir} className={`w-full text-left rounded-[12px] bg-papel p-2.5 border ${tarde ? "border-tomate border-2" : "border-transparent"} hover:border-linea`}>
        <span className="flex items-center justify-between gap-2"><span className="cifra text-[1.8rem]">#{p.numero}</span><InsigniaCanal canal={p.canal} /></span>
        <span className="block text-[13px] font-semibold text-ambar">{MODALIDAD[p.modalidad]}{p.mesa ? ` · mesa ${p.mesa}` : ""}{p.hora_pactada ? ` · ${hora(p.hora_pactada)}` : ""}</span>
        {p.estado === "pendiente_pago" && <span className="block text-[13px] text-brasa">{p.estado_pago === "por_verificar" ? "Verificando transferencia" : "Esperando transferencia"}</span>}
        {p.estado === "recibido" && <span className="block text-[13px] text-brasa">Por aceptar</span>}
        {tarde && <span className="block text-[13px] font-bold text-tomate-2">Retrasado</span>}
        {p.tiempo && ["en_preparacion", "en_horno"].includes(p.estado) && <span className="block text-[13px] mt-1"><Cronometro tiempo={p.tiempo} ahora={ahora} /></span>}
      </button>
    </li>
  );
}
