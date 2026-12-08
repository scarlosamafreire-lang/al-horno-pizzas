"use client";
// Cola de impresión de las dos impresoras: caja (tickets, precuentas, RIDE, cierres) y cocina (comandas).
// Reimprimir crea una COPIA marcada, con motivo y autorización; nunca un segundo original.
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { IMPRESION, fechaHora } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, ErrorCarga, Insignia, Nota, Panel, Vacio, useAvisos } from "@/components/ui";
import { usePuede } from "@/components/marco";

type Trabajo = { id: string; impresora_id: string; tipo: string; es_copia: boolean; copia_numero: number; estado: string; intentos: number; ultimo_error: string | null; motivo_copia: string | null; creado_en: string; impreso_en: string | null; contenido: string; pedido: number | null; autorizado: string | null };
type Datos = { impresoras: { id: string; nombre: string; adaptador: string; estado_simulado: string; pendientes: number; problemas: number }[]; trabajos: Trabajo[] };
const ESTADOS_SIM: Record<string, string> = { lista: "Lista", sin_papel: "Sin papel", desconectada: "Desconectada", acuse_perdido: "Imprime sin confirmar" };

export function Impresion() {
  const { datos, error, recargar } = useDatos<Datos>("/api/impresion", { vivo: true, intervalo: 15000 });
  const [ver, setVer] = useState<Trabajo | null>(null);
  const [copia, setCopia] = useState<Trabajo | null>(null);
  const [filtro, setFiltro] = useState<"" | "caja" | "cocina" | "problemas">("");
  const puede = usePuede();
  const avisar = useAvisos();
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const accion = async (cuerpo: Record<string, unknown>, ok: string) => { await api("/api/impresion", cuerpo); avisar(ok); await recargar(); };
  const lista = datos.trabajos.filter((t) => !filtro || (filtro === "problemas" ? ["error", "incierto"].includes(t.estado) : t.impresora_id === filtro));
  return (
    <div>
      <Encabezado titulo="Impresoras" descripcion="Dos impresoras separadas. En esta versión ambas son simuladas: el contenido queda guardado aquí tal como saldría en papel." />
      <div className="grid md:grid-cols-2 gap-4 mb-6">
        {datos.impresoras.map((i) => (
          <Panel key={i.id} titulo={i.nombre} acciones={<Insignia tono={i.estado_simulado === "lista" ? "albahaca" : "pomodoro"}>{ESTADOS_SIM[i.estado_simulado]}</Insignia>}>
            <p className="text-[14px] text-carbon-2">{i.id === "cocina" ? "Solo comandas, sin precios." : "Tickets internos, precuentas, RIDE y cierres de caja."} {i.pendientes} en cola · {i.problemas} con problema.</p>
            {puede("impresion.configurar") && <div className="mt-3">
              <p className="text-[13px] font-semibold text-carbon-2 mb-1">Simular estado del equipo</p>
              <div className="flex flex-wrap gap-1.5">{Object.entries(ESTADOS_SIM).map(([k, t]) => <button key={k} aria-pressed={i.estado_simulado === k} onClick={() => accion({ accion: "estado_simulado", impresora: i.id, estado: k }, `${i.nombre}: ${t.toLowerCase()}.`)} className={`rounded-md px-2.5 min-h-9 text-[14px] border ${i.estado_simulado === k ? "bg-carbon text-papel border-carbon" : "border-linea"}`}>{t}</button>)}</div>
            </div>}
          </Panel>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex gap-1.5">{([["", "Todos"], ["cocina", "Cocina"], ["caja", "Caja"], ["problemas", "Con problema"]] as const).map(([k, t]) => <button key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)} className={`rounded-full px-3 min-h-9 text-[14px] border ${filtro === k ? "bg-albahaca text-white border-albahaca" : "border-linea bg-papel"}`}>{t}</button>)}</div>
        <Boton onClick={() => accion({ accion: "procesar" }, "Cola procesada.")}>Procesar cola ahora</Boton>
      </div>
      <Panel sinRelleno>
        {!lista.length ? <Vacio titulo="Sin trabajos" /> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
          <thead><tr><th>Creado</th><th>Impresora</th><th>Documento</th><th>Pedido</th><th>Estado</th><th></th></tr></thead>
          <tbody>{lista.map((t) => (
            <tr key={t.id}>
              <td className="num whitespace-nowrap">{fechaHora(t.creado_en)}</td><td className="capitalize">{t.impresora_id}</td>
              <td>{t.tipo}{t.es_copia && <span className="block text-[13px] text-oregano">Copia {t.copia_numero} · {t.motivo_copia} · {t.autorizado}</span>}</td>
              <td className="num">{t.pedido ? `#${t.pedido}` : "—"}</td>
              <td><Insignia tono={t.estado === "impreso" ? "albahaca" : ["error", "incierto"].includes(t.estado) ? "pomodoro" : "ambar"}>{IMPRESION[t.estado]}</Insignia>{t.ultimo_error && <span className="block text-[13px] text-pomodoro max-w-56">{t.ultimo_error}</span>}</td>
              <td><div className="flex flex-wrap gap-1.5 justify-end">
                <Boton variante="fantasma" onClick={() => setVer(t)}>Ver</Boton>
                {t.estado === "incierto" && puede("impresion.reimprimir") && <Boton onClick={() => accion({ accion: "confirmar_impreso", id: t.id }, "Marcado como impreso.")}>Sí salió</Boton>}
                {["error", "incierto"].includes(t.estado) && puede("impresion.reimprimir") && <Boton onClick={() => accion({ accion: "reintentar", id: t.id }, "Se reintentará.")}>{t.estado === "incierto" ? "No salió: reintentar" : "Reintentar"}</Boton>}
                {t.estado === "impreso" && puede("impresion.reimprimir") && <Boton onClick={() => setCopia(t)}>Reimprimir copia</Boton>}
              </div></td>
            </tr>))}</tbody></table></div>}
      </Panel>
      <Dialogo abierto={Boolean(ver)} alCerrar={() => setVer(null)} titulo={ver ? `${ver.tipo} · ${ver.impresora_id}` : ""}>
        {ver && <pre className="bg-white border border-linea rounded-lg p-4 text-[13px] leading-snug overflow-x-auto font-mono">{ver.contenido}</pre>}
      </Dialogo>
      {copia && <FormaCopia trabajo={copia} alCerrar={() => setCopia(null)} alEnviar={async (m) => { await accion({ accion: "reimprimir", id: copia.id, motivo: m }, "Copia enviada a la impresora."); setCopia(null); }} />}
    </div>
  );
}

function FormaCopia({ trabajo, alCerrar, alEnviar }: { trabajo: Trabajo; alCerrar: () => void; alEnviar: (m: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState("");
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Reimprimir copia">
      <Nota>Saldrá marcada como COPIA y quedará registrada con tu nombre. {trabajo.tipo === "comanda" ? "Cocina no debe preparar dos veces el mismo pedido." : ""}</Nota>
      <Campo etiqueta="Motivo" className="mt-3">{(id) => <input id={id} className="entrada" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: papel atascado, comanda manchada" autoFocus />}</Campo>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" disabled={motivo.trim().length < 4} onClick={() => alEnviar(motivo.trim())}>Reimprimir copia</Boton></div>
    </Dialogo>
  );
}
