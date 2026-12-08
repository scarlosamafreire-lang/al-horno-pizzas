"use client";
// Despacho: pedidos listos y en camino. Cada modalidad tiene su propio cierre (mostrador, mesa, retiro, domicilio).
import { useState } from "react";
import { api, useDatos, useAhora } from "@/lib/cliente";
import { ACCION_CIERRE, MODALIDAD, hora } from "@/lib/etiquetas";
import { Boton, Cargando, Encabezado, ErrorCarga, Vacio, useAvisos } from "@/components/ui";
import { DetallePedido, TicketPedido } from "@/components/pedido";
import type { FilaPedido } from "@/components/cola";

type Fila = FilaPedido & { version: number; listo_en: string | null };

export function Despacho() {
  const { datos, error, recargar } = useDatos<{ pedidos: Fila[] }>("/api/pedidos?vista=despacho", { vivo: true, intervalo: 20000 });
  const ahora = useAhora(30000);
  const avisar = useAvisos();
  const [abierto, setAbierto] = useState<string | null>(null);
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const cerrar = async (p: Fila) => { await api(`/api/pedidos/${p.id}/accion`, { accion: ACCION_CIERRE[p.modalidad].accion, version: p.version }); avisar(`#${p.numero} cerrado.`); await recargar(); };
  return (
    <div>
      <Encabezado titulo="Despacho" descripcion="Entrega cada pedido según su modalidad. A domicilio se confirma con evidencia de entrega." />
      {datos.pedidos.length === 0 ? <Vacio titulo="Nada por entregar" texto="Los pedidos aparecen aquí en cuanto cocina los marca como listos." /> : (
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-5">
          {(["para_llevar", "servir", "retirar", "domicilio"] as const).map((m) => {
            const ps = datos.pedidos.filter((p) => p.modalidad === m);
            return (
              <section key={m} aria-label={MODALIDAD[m]}>
                <h2 className="font-semibold mb-3">{MODALIDAD[m]} <span className="num text-oregano">{ps.length}</span></h2>
                <div className="flex flex-col gap-6 pt-2">
                  {ps.map((p) => (
                    <TicketPedido key={p.id} p={p} ahora={ahora} alAbrir={() => setAbierto(p.id)}>
                      {p.listo_en && <p className="text-[13px] text-oregano">Listo desde las {hora(p.listo_en)}{p.repartidor ? ` · ${p.repartidor}` : ""}</p>}
                      {p.estado === "listo" && m !== "domicilio" && <Boton variante="primario" onClick={() => cerrar(p)}>{ACCION_CIERRE[m].texto}</Boton>}
                      {m === "domicilio" && <Boton variante="primario" onClick={() => setAbierto(p.id)}>{p.estado === "listo" ? "Despachar" : "Confirmar entrega"}</Boton>}
                    </TicketPedido>
                  ))}
                  {!ps.length && <p className="text-oregano text-[14px]">Sin pedidos.</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      <DetallePedido id={abierto} alCerrar={() => { setAbierto(null); void recargar(); }} />
    </div>
  );
}
