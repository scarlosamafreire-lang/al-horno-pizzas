"use client";
// KDS: pantalla de cocina. Muestra la misma comanda que salió por la impresora de cocina (sin precios), con canal y
// modalidad destacados y el cronómetro REAL desde la emisión (hora del servidor). Dos acciones: al horno y listo.
// Modo alta visibilidad (letra grande para 2–3 m) y pantalla completa; ambos se recuerdan en este dispositivo.
import { useEffect, useState } from "react";
import { api, useDatos, useAhora, useEstadoVivo } from "@/lib/cliente";
import { CANAL, MODALIDAD, hora } from "@/lib/etiquetas";
import { Boton, BarraCalor, Cargando, Cronometro, HorasPedido, ErrorCarga, Icono, InsigniaCanal, Vacio, useAvisos, type Tiempo } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";

type P = { creado_en: string; comanda_emitida_en: string | null; horno_en: string | null; id: string; numero: number; canal: string; modalidad: string; estado: string; version: number; mesa: string | null; hora_pactada: string | null; referencia_retiro: string | null; id_externo: string | null; tiempo: Tiempo; impresion_problemas: number;
  items: { cantidad: number; descripcion: string; extras: { nombre: string; incluido?: boolean }[]; notas: string }[];
  modificacion: { revision: number; motivo: string; cambios: { tipo: "agregado" | "retirado" | "modificado"; descripcion: string; antes?: string; despues?: string }[] } | null };

// Cambios pedidos después de emitir la comanda: tres marcas inconfundibles también sin color (signo + palabra)
const MARCA_CAMBIO: Record<string, { signo: string; texto: string; clase: string }> = {
  agregado: { signo: "+", texto: "Agregar", clase: "bg-albahaca text-white" },
  retirado: { signo: "−", texto: "Retirar", clase: "bg-tomate text-white" },
  modificado: { signo: "~", texto: "Cambiar", clase: "bg-brasa-viva text-carbon" },
};

const ICONO_MOD: Record<string, string> = { para_llevar: "bolsa", servir: "mesa", retirar: "mano", domicilio: "moto" };

function usePreferencia(clave: string, inicial: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(inicial);
  useEffect(() => { const g = localStorage.getItem(clave); if (g != null) setV(g === "1"); }, [clave]);
  return [v, (n: boolean) => { setV(n); localStorage.setItem(clave, n ? "1" : "0"); }];
}

export function Cocina() {
  const { datos, error, recargar } = useDatos<{ pedidos: P[]; listos: P[] }>("/api/cocina", { vivo: true, intervalo: 15000 });
  const ahora = useAhora();
  const vivo = useEstadoVivo();
  const avisar = useAvisos();
  const [abierto, setAbierto] = useState<string | null>(null);
  const [alta, setAlta] = usePreferencia("ahp.kds.alta", false);
  const [completa, setCompleta] = useState(false);
  useEffect(() => { const f = () => setCompleta(Boolean(document.fullscreenElement)); document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);
  const pantallaCompleta = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { avisar("Este navegador no permite pantalla completa aquí.", "error"); }
  };
  const mover = async (p: P, accion: "en_horno" | "listo") => {
    await api(`/api/pedidos/${p.id}/accion`, { accion, version: p.version });
    if (accion === "listo") avisar(`#${p.numero} listo para ${MODALIDAD[p.modalidad].toLowerCase()}.`);
    await recargar();
  };
  const enterado = async (p: P) => {
    await api(`/api/pedidos/${p.id}/accion`, { accion: "confirmar_modificacion" });
    avisar(`Cambio del #${p.numero} confirmado.`);
    await recargar();
  };
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;

  const minutos = (p: P) => p.tiempo ? (ahora - new Date(p.tiempo.desde).getTime()) / 60000 : 0;
  const esTarde = (p: P) => Boolean(p.tiempo && minutos(p) > p.tiempo.eta_max);
  // los retrasados primero, luego por antigüedad: nunca se reordena por canal
  const pedidos = [...datos.pedidos].sort((a, b) => Number(esTarde(b)) - Number(esTarde(a)) || minutos(b) - minutos(a));
  const tarde = pedidos.filter(esTarde).length;
  const enPrep = pedidos.filter((p) => p.estado === "en_preparacion").length;
  const enHorno = pedidos.filter((p) => p.estado === "en_horno").length;
  const fallosImpresion = pedidos.reduce((s, p) => s + p.impresion_problemas, 0);

  return (
    <div className={alta ? "kds-alta" : ""}>
      <header className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="condensada uppercase">Cocina</h1>
        <div className="flex flex-wrap gap-2">
          <Boton variante={alta ? "primario" : "secundario"} aria-pressed={alta} onClick={() => setAlta(!alta)}>Alta visibilidad</Boton>
          <Boton variante="secundario" aria-pressed={completa} onClick={pantallaCompleta}><Icono nombre="pantalla" />{completa ? "Salir de pantalla completa" : "Pantalla completa"}</Boton>
        </div>
      </header>

      {/* Tablero de estado: conteos reales y salud de conexión e impresión */}
      <section aria-label="Estado de la cocina" className="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-6">
        {[
          { t: "En preparación", n: enPrep, c: "bg-papel" },
          { t: "En horno", n: enHorno, c: "bg-brasa-claro" },
          { t: "Listos sin entregar", n: datos.listos.length, c: "bg-albahaca-claro" },
        ].map((x) => <div key={x.t} className={`rounded-[14px] border border-linea px-4 py-3 ${x.c}`}><p className="text-[13px] font-semibold text-carbon-2">{x.t}</p><p className="cifra text-[2.2rem]">{x.n}</p></div>)}
        <div role="status" className={`rounded-[14px] border px-4 py-3 ${tarde ? "bg-tomate text-white border-tomate alerta-retraso" : "bg-papel border-linea"}`}>
          <p className="text-[13px] font-semibold flex items-center gap-1.5"><Icono nombre="reloj" tam={16} />Retrasados</p>
          <p className="cifra text-[2.2rem]">{tarde}</p>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-[14px] border border-linea bg-papel px-4 py-3 flex flex-col justify-center gap-1.5 text-[14px]">
          <p className="flex items-center gap-2" role="status"><Icono nombre="senal" tam={18} className={vivo === "conectado" ? "text-albahaca" : "text-tomate"} />{vivo === "conectado" ? "Conectado en vivo" : <strong className="text-tomate">Sin conexión: reconectando…</strong>}</p>
          <p className="flex items-center gap-2"><Icono nombre="impresora" tam={18} className={fallosImpresion ? "text-tomate" : "text-albahaca"} />{fallosImpresion ? <a href="/impresion" className="font-semibold text-tomate underline">{fallosImpresion} comanda{fallosImpresion === 1 ? "" : "s"} sin imprimir</a> : "Impresión de comandas al día"}</p>
        </div>
      </section>

      {datos.listos.length > 0 && <p className="mb-5 text-[15px] flex flex-wrap items-center gap-2"><span className="font-semibold">Esperando entrega:</span>{datos.listos.map((p) => <span key={p.id} className="num font-bold rounded-full bg-albahaca text-white px-3 py-0.5">#{p.numero}</span>)}</p>}

      {pedidos.length === 0 ? <Vacio titulo="Sin comandas" texto="Cuando caja confirme un pedido aparecerá aquí y en la impresora de cocina." /> : (
        <div className={`grid gap-x-4 gap-y-8 pt-2 ${alta ? "sm:grid-cols-2 2xl:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"}`}>
          {pedidos.map((p) => {
            const late = esTarde(p);
            const horno = p.estado === "en_horno";
            return (
              <article key={p.id} className={`ticket p-4 pt-5 flex flex-col gap-3 ${late ? "ring-[3px] ring-tomate alerta-retraso" : horno ? "ring-2 ring-brasa-viva/60" : ""}`} aria-label={`Comanda ${p.numero}`}>
                {late && <p className="-mx-4 -mt-5 mb-1 px-4 py-1.5 bg-tomate text-white font-bold flex items-center gap-2 rounded-none"><Icono nombre="alerta" tam={18} />Retrasado {Math.floor(minutos(p) - (p.tiempo?.eta_max ?? 0))} min sobre lo estimado</p>}
                <div className="flex items-start justify-between gap-2">
                  <button onClick={() => setAbierto(p.id)} className="cifra cifra-kds text-[3.2rem] hover:underline" aria-label={`Abrir pedido ${p.numero}`}>#{p.numero}</button>
                  <div className="flex flex-col items-end gap-1">
                    <span className="rounded-[10px] bg-carbon text-papel px-2.5 py-1 font-bold text-[16px] flex items-center gap-1.5"><Icono nombre={ICONO_MOD[p.modalidad] ?? "bolsa"} tam={18} />{MODALIDAD[p.modalidad]}{p.modalidad === "servir" && p.mesa ? ` · mesa ${p.mesa}` : ""}</span>
                    <InsigniaCanal canal={p.canal} />
                  </div>
                </div>
                {/* estado como tres pasos: preparación → horno → listo */}
                <ol aria-label="Estado" className="grid grid-cols-3 gap-1 text-[12px] font-semibold">
                  {[["Preparación", true], ["Horno", horno], ["Listo", false]].map(([t, on], i) => <li key={i} className={`rounded-full text-center py-1 ${on ? (i === 1 ? "bg-brasa-viva text-carbon" : "bg-carbon text-papel") : "bg-harina-2 text-oregano"}`} aria-current={(i === 0 && !horno) || (i === 1 && horno) ? "step" : undefined}>{t as string}</li>)}
                </ol>
                {p.modificacion && (
                  <section role="alert" aria-label={`Pedido ${p.numero} modificado`} className="rounded-[12px] border-[3px] border-carbon bg-papel p-3 flex flex-col gap-2">
                    <p className="condensada uppercase font-bold text-[18px] flex items-center gap-2"><Icono nombre="alerta" tam={20} className="text-tomate" />Pedido modificado</p>
                    <ul className={`flex flex-col gap-1.5 ${alta ? "text-[20px]" : "text-[16px]"}`}>
                      {p.modificacion.cambios.map((c, k) => {
                        const m = MARCA_CAMBIO[c.tipo] ?? MARCA_CAMBIO.modificado;
                        return <li key={k} className="flex items-start gap-2"><span className={`num shrink-0 rounded-[8px] px-2 py-0.5 font-bold text-[0.8em] ${m.clase}`}>{m.signo} {m.texto}</span>
                          <span>{c.descripcion}{c.antes && c.despues ? <span className="block text-[0.85em] text-carbon-2">{c.antes} → {c.despues}</span> : null}</span></li>;
                      })}
                    </ul>
                    {p.modificacion.motivo && <p className="text-[14px] text-carbon-2">Motivo: {p.modificacion.motivo}</p>}
                    <Boton variante="primario" grande onClick={() => enterado(p)}><Icono nombre="ok" />Enterado</Boton>
                  </section>
                )}
                {(p.hora_pactada || p.referencia_retiro || p.id_externo) && <p className="text-[14px] font-semibold">{[p.hora_pactada && `Para las ${hora(p.hora_pactada)}`, p.referencia_retiro && `Retira ${p.referencia_retiro}`, p.id_externo && `${CANAL[p.canal]} ${p.id_externo}`].filter(Boolean).join(" · ")}</p>}
                <ul className={`flex flex-col gap-2 leading-snug ${alta ? "text-[22px]" : "text-[18px]"}`}>
                  {p.items.map((i, k) => <li key={k}><span className="num font-bold">{i.cantidad}×</span> {i.descripcion}
                    {i.extras?.some((x) => !x.incluido) && <span className="block text-[0.85em] text-carbon-2">+ {i.extras.filter((x) => !x.incluido).map((x) => x.nombre).join(", ")}</span>}
                    {i.notas && <span className="block text-[0.85em] font-semibold text-brasa">⚑ {i.notas}</span>}</li>)}
                </ul>
                <div className="flex flex-col gap-1.5"><HorasPedido creado={p.creado_en} preparacion={p.comanda_emitida_en} horno={p.horno_en} /><Cronometro tiempo={p.tiempo} ahora={ahora} /><BarraCalor tiempo={p.tiempo} ahora={ahora} /></div>
                {p.impresion_problemas > 0 && <p className="rounded-[10px] bg-tomate-claro text-tomate-2 px-3 py-2 text-[14px] font-semibold flex items-center gap-2"><Icono nombre="impresora" tam={18} />La comanda impresa falló: revisa Impresoras</p>}
                <div className="grid grid-cols-2 gap-2 mt-auto">
                  {p.estado === "en_preparacion" ? <Boton variante="brasa" grande onClick={() => mover(p, "en_horno")}><Icono nombre="horno" />Al horno</Boton> : <span className="flex items-center justify-center gap-1.5 rounded-[10px] bg-brasa-claro font-semibold text-[#7a2f12] min-h-14"><Icono nombre="llama" />En horno</span>}
                  <Boton variante="listo" grande disabled={Boolean(p.modificacion)} title={p.modificacion ? "Confirma primero el cambio del pedido" : undefined} onClick={() => mover(p, "listo")}><Icono nombre="ok" />Listo</Boton>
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
