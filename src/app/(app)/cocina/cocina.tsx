"use client";
// KDS: pantalla de cocina. Muestra la misma comanda que salió por la impresora de cocina (sin precios),
// con canal y modalidad destacados y el cronómetro desde la emisión. Dos acciones: al horno y listo.
import { useState } from "react";
import { api, useDatos, useAhora } from "@/lib/cliente";
import { CANAL, MODALIDAD, hora } from "@/lib/etiquetas";
import { Boton, BarraCalor, Cargando, Cronometro, ErrorCarga, Insignia, InsigniaCanal, Vacio, useAvisos, type Tiempo } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";

type P = { id: string; numero: number; canal: string; modalidad: string; estado: string; version: number; mesa: string | null; hora_pactada: string | null; referencia_retiro: string | null; id_externo: string | null; tiempo: Tiempo; impresion_problemas: number;
  items: { cantidad: number; descripcion: string; extras: { nombre: string }[]; notas: string }[] };

export function Cocina() {
  const { datos, error, recargar } = useDatos<{ pedidos: P[]; listos: P[] }>("/api/cocina", { vivo: true, intervalo: 15000 });
  const ahora = useAhora();
  const avisar = useAvisos();
  const [abierto, setAbierto] = useState<string | null>(null);
  const mover = async (p: P, accion: "en_horno" | "listo") => {
    await api(`/api/pedidos/${p.id}/accion`, { accion, version: p.version });
    if (accion === "listo") avisar(`#${p.numero} listo para ${MODALIDAD[p.modalidad].toLowerCase()}.`);
    await recargar();
  };
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3 mb-5">
        <h1 className="condensada text-3xl font-bold">Cocina <span className="num text-oregano text-2xl">{datos.pedidos.length} en marcha</span></h1>
        {datos.listos.length > 0 && <p className="text-[15px]">Esperando entrega: {datos.listos.map((p) => <span key={p.id} className="num font-bold ml-2">#{p.numero}</span>)}</p>}
      </div>
      {datos.pedidos.length === 0 ? <Vacio titulo="Sin comandas" texto="Cuando caja confirme un pedido aparecerá aquí y en la impresora de cocina." /> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-x-4 gap-y-7 pt-2">
          {datos.pedidos.map((p) => {
            const tarde = p.tiempo && (ahora - new Date(p.tiempo.desde).getTime()) / 60000 > p.tiempo.eta_max;
            return (
              <article key={p.id} className={`ticket p-4 pt-5 flex flex-col gap-3 ${tarde ? "ring-2 ring-pomodoro" : ""}`} aria-label={`Comanda ${p.numero}`}>
                <div className="flex items-start justify-between gap-2">
                  <button onClick={() => setAbierto(p.id)} className="condensada text-5xl font-bold leading-none num hover:underline">#{p.numero}</button>
                  <div className="flex flex-col items-end gap-1">
                    <span className="rounded-md bg-carbon text-papel px-2.5 py-1 font-bold text-[16px]">{MODALIDAD[p.modalidad]}{p.modalidad === "servir" && p.mesa ? ` · mesa ${p.mesa}` : ""}</span>
                    <InsigniaCanal canal={p.canal} />
                  </div>
                </div>
                {(p.hora_pactada || p.referencia_retiro || p.id_externo) && <p className="text-[14px] font-semibold">{[p.hora_pactada && `Para las ${hora(p.hora_pactada)}`, p.referencia_retiro && `Retira ${p.referencia_retiro}`, p.id_externo && `${CANAL[p.canal]} ${p.id_externo}`].filter(Boolean).join(" · ")}</p>}
                <ul className="flex flex-col gap-2 text-[18px] leading-snug">
                  {p.items.map((i, k) => <li key={k}><span className="num font-bold">{i.cantidad}×</span> {i.descripcion}
                    {i.extras?.length > 0 && <span className="block text-[15px] text-carbon-2">+ {i.extras.map((x) => x.nombre).join(", ")}</span>}
                    {i.notas && <span className="block text-[15px] font-semibold text-brasa">{i.notas}</span>}</li>)}
                </ul>
                <div><Cronometro tiempo={p.tiempo} ahora={ahora} /><BarraCalor tiempo={p.tiempo} ahora={ahora} /></div>
                {p.impresion_problemas > 0 && <Insignia tono="pomodoro">La comanda impresa falló: revisa Impresoras</Insignia>}
                <div className="grid grid-cols-2 gap-2 mt-auto">
                  {p.estado === "en_preparacion" ? <Boton variante="brasa" grande onClick={() => mover(p, "en_horno")}>Al horno</Boton> : <span className="flex items-center justify-center rounded-lg bg-brasa-claro font-semibold text-[#9a3510]">En horno</span>}
                  <Boton variante="primario" grande onClick={() => mover(p, "listo")}>Listo</Boton>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <DetallePedido id={abierto} alCerrar={() => setAbierto(null)} />
    </div>
  );
}
