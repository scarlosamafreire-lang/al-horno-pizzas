"use client";
// Cola en vivo de pedidos con filtros de canal, modalidad y estado. La usan caja, pedidos y tracker.
import { useState } from "react";
import { useDatos, useAhora } from "@/lib/cliente";
import { CANAL, MODALIDAD, ESTADO } from "@/lib/etiquetas";
import { Cargando, ErrorCarga, Vacio, type Tiempo } from "./ui";
import { TicketPedido } from "./pedido";

export type FilaPedido = { id: string; numero: number; canal: string; modalidad: string; estado: string; estado_pago: string; estado_fiscal: string; mesa: string | null; resumen: string | null; tiempo: Tiempo; total_centavos: string; impresion_problemas: number; alerta: boolean; nombre_cliente: string | null; id_externo: string | null; hora_pactada: string | null; referencia_retiro: string | null; creado_en: string; cierre: string | null; mapeo_incompleto: boolean; repartidor: string | null };

export function Filtros({ canal, setCanal, modalidad, setModalidad, estado, setEstado }: { canal: string; setCanal: (v: string) => void; modalidad: string; setModalidad: (v: string) => void; estado?: string; setEstado?: (v: string) => void }) {
  const sel = (id: string, et: string, v: string, f: (v: string) => void, op: Record<string, string>) => (
    <label className="flex flex-col gap-1 text-[13px] font-semibold text-carbon-2" htmlFor={id}>{et}
      <select id={id} className="entrada min-h-10 py-1 font-normal text-[15px]" value={v} onChange={(e) => f(e.target.value)}><option value="">Todos</option>{Object.entries(op).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
  );
  return <div className="flex flex-wrap gap-3 mb-4">{sel("f-canal", "Canal", canal, setCanal, CANAL)}{sel("f-mod", "Modalidad", modalidad, setModalidad, MODALIDAD)}{setEstado && sel("f-est", "Estado", estado ?? "", setEstado, ESTADO)}</div>;
}

export function ColaPedidos({ vista = "activos", alAbrir, agrupar = true }: { vista?: string; alAbrir: (id: string) => void; agrupar?: boolean }) {
  const [canal, setCanal] = useState(""), [modalidad, setModalidad] = useState(""), [estado, setEstado] = useState("");
  const qs = new URLSearchParams({ vista, ...(canal && { canal }), ...(modalidad && { modalidad }), ...(estado && { estado }) });
  const { datos, error, recargar } = useDatos<{ pedidos: FilaPedido[] }>(`/api/pedidos?${qs}`, { vivo: true, intervalo: 20000 });
  const ahora = useAhora();
  const lista = datos?.pedidos ?? [];
  const grupos = agrupar ? [
    { titulo: "Necesitan a caja", filtro: (p: FilaPedido) => p.estado === "pendiente_pago" || (p.estado === "recibido") || (p.estado_pago === "pendiente" && p.canal === "mostrador" && p.estado !== "cancelado") || p.impresion_problemas > 0 },
    { titulo: "En cocina", filtro: (p: FilaPedido) => ["confirmado", "en_preparacion", "en_horno"].includes(p.estado) },
    { titulo: "Listos y en camino", filtro: (p: FilaPedido) => ["listo", "en_camino"].includes(p.estado) },
  ] : [{ titulo: "", filtro: () => true }];
  const usados = new Set<string>();
  return (
    <div>
      <Filtros canal={canal} setCanal={setCanal} modalidad={modalidad} setModalidad={setModalidad} estado={estado} setEstado={setEstado} />
      {error && !datos && <ErrorCarga error={error} reintentar={recargar} />}
      {!datos && !error && <Cargando />}
      {datos && lista.length === 0 && <Vacio titulo="No hay pedidos con estos filtros" texto="Los pedidos nuevos aparecen aquí al instante, vengan del mostrador, WhatsApp o las plataformas." />}
      {grupos.map((g) => {
        const ps = lista.filter((p) => !usados.has(p.id) && g.filtro(p));
        ps.forEach((p) => usados.add(p.id));
        if (!ps.length) return null;
        return (
          <section key={g.titulo} className="mb-6">
            {g.titulo && <h2 className="font-semibold mb-3">{g.titulo} <span className="num text-oregano">{ps.length}</span></h2>}
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-x-4 gap-y-6 pt-2">
              {ps.map((p) => <TicketPedido key={p.id} p={p} ahora={ahora} alAbrir={() => alAbrir(p.id)} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
