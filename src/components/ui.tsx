"use client";
// Componentes de interfaz compartidos. Cada botón ejecuta una acción real; mientras trabaja se bloquea
// (evita dobles cobros o dobles comandas por doble toque) y los errores del servidor se muestran tal cual.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { CANAL, MODALIDAD, ESTADO, PAGO, FISCAL } from "@/lib/etiquetas";

type Tono = "neutro" | "albahaca" | "brasa" | "ambar" | "pomodoro" | "cielo" | "carbon";
const TONOS: Record<Tono, string> = {
  neutro: "bg-harina-2 text-carbon-2", albahaca: "bg-albahaca-claro text-albahaca-2", brasa: "bg-brasa-claro text-[#9a3510]",
  ambar: "bg-ambar-claro text-[#7a4e0c]", pomodoro: "bg-pomodoro-claro text-pomodoro", cielo: "bg-cielo-claro text-cielo", carbon: "bg-carbon text-papel",
};

// ── Avisos (región viva para lectores de pantalla) ──
type Aviso = { id: number; texto: string; tipo: "ok" | "error" };
const CtxAvisos = createContext<(texto: string, tipo?: "ok" | "error") => void>(() => {});
export const useAvisos = () => useContext(CtxAvisos);
export function ProveedorAvisos({ children }: { children: React.ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const avisar = useCallback((texto: string, tipo: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setAvisos((a) => [...a.slice(-3), { id, texto, tipo }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), tipo === "error" ? 9000 : 4000);
  }, []);
  return (
    <CtxAvisos.Provider value={avisar}>
      {children}
      <div aria-live="polite" className="fixed bottom-20 md:bottom-5 right-4 left-4 md:left-auto z-50 flex flex-col gap-2 md:w-96">
        {avisos.map((a) => (
          <div key={a.id} role={a.tipo === "error" ? "alert" : "status"} className={`rounded-lg px-4 py-3 shadow-lg text-[15px] ${a.tipo === "error" ? "bg-pomodoro text-white" : "bg-carbon text-papel"}`}>
            {a.texto}
          </div>
        ))}
      </div>
    </CtxAvisos.Provider>
  );
}

// ── Botón ──
type PropsBoton = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  variante?: "primario" | "secundario" | "peligro" | "fantasma" | "brasa"; grande?: boolean;
  onClick?: () => unknown | Promise<unknown>; exito?: string;
};
export function Boton({ variante = "secundario", grande, onClick, exito, className = "", children, disabled, type = "button", ...r }: PropsBoton) {
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAvisos();
  const estilos = {
    primario: "bg-albahaca text-white hover:bg-albahaca-2 border-transparent",
    brasa: "bg-brasa text-white hover:bg-[#c74814] border-transparent",
    secundario: "bg-papel text-carbon border-linea hover:border-carbon-2",
    peligro: "bg-papel text-pomodoro border-pomodoro/40 hover:bg-pomodoro-claro",
    fantasma: "bg-transparent text-carbon-2 border-transparent hover:bg-harina-2",
  }[variante];
  return (
    <button type={type} {...r} disabled={disabled || ocupado} aria-busy={ocupado || undefined}
      onClick={onClick ? async () => {
        if (ocupado) return;
        setOcupado(true);
        try { await onClick(); if (exito) avisar(exito); } catch (e) { avisar((e as Error).message, "error"); } finally { setOcupado(false); }
      } : undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${grande ? "min-h-14 px-5 text-base" : "min-h-11 px-4 text-[15px]"} ${estilos} ${className}`}>
      {ocupado ? <span className="latido">Procesando…</span> : children}
    </button>
  );
}

// ── Estructura ──
export function Encabezado({ titulo, descripcion, acciones }: { titulo: string; descripcion?: React.ReactNode; acciones?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="condensada text-3xl font-bold leading-tight">{titulo}</h1>
        {descripcion && <p className="text-oregano mt-1 max-w-[70ch]">{descripcion}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </header>
  );
}

export function Panel({ titulo, acciones, children, className = "", sinRelleno }: { titulo?: React.ReactNode; acciones?: React.ReactNode; children: React.ReactNode; className?: string; sinRelleno?: boolean }) {
  return (
    <section className={`bg-papel rounded-xl border border-linea ${className}`}>
      {(titulo || acciones) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2">
          {titulo && <h2 className="font-semibold text-[16px]">{titulo}</h2>}
          {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
        </div>
      )}
      <div className={sinRelleno ? "" : "px-4 pb-4 pt-1"}>{children}</div>
    </section>
  );
}

export function Insignia({ tono = "neutro", children, className = "" }: { tono?: Tono; children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[13px] font-semibold whitespace-nowrap ${TONOS[tono]} ${className}`}>{children}</span>;
}

const TONO_CANAL: Record<string, Tono> = { mostrador: "carbon", whatsapp: "albahaca", pedidosya: "pomodoro", ubereats: "cielo" };
export const InsigniaCanal = ({ canal }: { canal: string }) => <Insignia tono={TONO_CANAL[canal] ?? "neutro"}>{CANAL[canal] ?? canal}</Insignia>;
export const InsigniaModalidad = ({ modalidad, mesa }: { modalidad: string; mesa?: string | null }) =>
  <Insignia tono="ambar">{MODALIDAD[modalidad] ?? modalidad}{modalidad === "servir" && mesa ? ` · mesa ${mesa}` : ""}</Insignia>;
const TONO_ESTADO: Record<string, Tono> = { recibido: "cielo", pendiente_pago: "ambar", confirmado: "cielo", en_preparacion: "brasa", en_horno: "brasa", listo: "albahaca", en_camino: "cielo", finalizado: "neutro", cancelado: "pomodoro" };
export const InsigniaEstado = ({ estado }: { estado: string }) => <Insignia tono={TONO_ESTADO[estado] ?? "neutro"}>{ESTADO[estado] ?? estado}</Insignia>;
const TONO_PAGO: Record<string, Tono> = { pendiente: "ambar", por_verificar: "brasa", pagado: "albahaca", pagado_plataforma: "albahaca", reembolsado: "neutro", rechazado: "pomodoro" };
export const InsigniaPago = ({ estado }: { estado: string }) => <Insignia tono={TONO_PAGO[estado] ?? "neutro"}>{PAGO[estado] ?? estado}</Insignia>;
const TONO_FISCAL: Record<string, Tono> = { pendiente: "ambar", emitido: "cielo", autorizado: "albahaca", rechazado: "pomodoro", incidencia: "pomodoro", no_aplica: "neutro" };
export const InsigniaFiscal = ({ estado }: { estado: string }) => <Insignia tono={TONO_FISCAL[estado] ?? "neutro"}>{FISCAL[estado] ?? estado}</Insignia>;

export function Vacio({ titulo, texto, accion }: { titulo: string; texto?: string; accion?: React.ReactNode }) {
  return (
    <div className="text-center py-10 px-4">
      <p className="font-semibold">{titulo}</p>
      {texto && <p className="text-oregano mt-1 max-w-[52ch] mx-auto">{texto}</p>}
      {accion && <div className="mt-4">{accion}</div>}
    </div>
  );
}

export function Cargando({ texto = "Cargando…" }: { texto?: string }) {
  return <p className="text-oregano py-8 text-center latido" role="status">{texto}</p>;
}
export function ErrorCarga({ error, reintentar }: { error: string; reintentar?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-pomodoro/40 bg-pomodoro-claro text-pomodoro px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <span>No se pudo cargar: {error}</span>{reintentar && <Boton onClick={reintentar}>Reintentar</Boton>}
    </div>
  );
}
export function Nota({ tono = "ambar", children }: { tono?: Tono; children: React.ReactNode }) {
  return <div className={`rounded-lg px-3 py-2 text-[14px] ${TONOS[tono]}`}>{children}</div>;
}

// ── Formularios ──
export function Campo({ etiqueta, ayuda, children, className = "" }: { etiqueta: string; ayuda?: string; children: (id: string) => React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-[14px] font-semibold text-carbon-2">{etiqueta}</label>
      {children(id)}
      {ayuda && <span className="text-[13px] text-oregano">{ayuda}</span>}
    </div>
  );
}

/** Monto en dólares que se guarda en centavos enteros. */
export function EntradaDolares({ id, centavos, alCambiar, ...r }: { id?: string; centavos: number | null; alCambiar: (c: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [texto, setTexto] = useState(centavos == null ? "" : (centavos / 100).toFixed(2));
  const ultimo = useRef(centavos);
  useEffect(() => { if (centavos !== ultimo.current) { setTexto(centavos == null ? "" : (centavos / 100).toFixed(2)); ultimo.current = centavos; } }, [centavos]);
  return (
    <input id={id} inputMode="decimal" className="entrada num" value={texto} {...r}
      onChange={(e) => {
        const t = e.target.value.replace(",", ".");
        if (!/^\d*(\.\d{0,2})?$/.test(t)) return;
        setTexto(t);
        const c = t === "" ? null : Math.round(Number(t) * 100);
        ultimo.current = c; alCambiar(c);
      }} />
  );
}

// ── Diálogo modal nativo (foco atrapado y Escape por el navegador) ──
export function Dialogo({ abierto, alCerrar, titulo, children, ancho = "max-w-lg" }: { abierto: boolean; alCerrar: () => void; titulo: string; children: React.ReactNode; ancho?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (abierto && !d.open) d.showModal(); if (!abierto && d.open) d.close(); }, [abierto]);
  return (
    <dialog ref={ref} onClose={alCerrar} aria-label={titulo} className={`w-[calc(100%-2rem)] ${ancho} rounded-2xl p-0 bg-papel text-carbon m-auto`}>
      {abierto && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <h2 className="condensada text-2xl font-bold">{titulo}</h2>
            <button onClick={alCerrar} className="min-h-11 min-w-11 rounded-lg hover:bg-harina-2 text-xl" aria-label="Cerrar">×</button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

// ── Pestañas ──
export function Pestanas<T extends string>({ opciones, valor, alCambiar, etiqueta }: { opciones: { valor: T; texto: string; cuenta?: number }[]; valor: T; alCambiar: (v: T) => void; etiqueta: string }) {
  return (
    <div role="tablist" aria-label={etiqueta} className="flex gap-1 overflow-x-auto rounded-lg bg-harina-2 p-1 mb-4 w-full md:w-fit">
      {opciones.map((o) => (
        <button key={o.valor} role="tab" aria-selected={valor === o.valor} onClick={() => alCambiar(o.valor)}
          className={`min-h-10 px-3 rounded-md text-[14px] font-semibold whitespace-nowrap ${valor === o.valor ? "bg-papel text-carbon shadow-sm" : "text-carbon-2 hover:text-carbon"}`}>
          {o.texto}{o.cuenta != null && <span className="ml-1.5 num text-oregano">{o.cuenta}</span>}
        </button>
      ))}
    </div>
  );
}

// ── Tiempo de cocina ──
export type Tiempo = { desde: string; eta_min: number | null; eta_max: number; transcurrido_min: number; estimado_listo: string; retrasado: boolean } | null;
export function BarraCalor({ tiempo, ahora, activo = true }: { tiempo: Tiempo; ahora: number; activo?: boolean }) {
  if (!tiempo) return null;
  const min = (ahora - new Date(tiempo.desde).getTime()) / 60000;
  const frac = Math.min(1, min / tiempo.eta_max);
  const color = !activo ? "var(--color-albahaca)" : min > tiempo.eta_max ? "var(--color-pomodoro)" : frac > 0.66 ? "var(--color-brasa)" : frac > 0.4 ? "var(--color-ambar)" : "var(--color-albahaca)";
  return (
    <div className="calor" role="progressbar" aria-label="Tiempo de cocina" aria-valuemin={0} aria-valuemax={tiempo.eta_max} aria-valuenow={Math.floor(min)}>
      <span style={{ width: `${Math.max(4, frac * 100)}%`, background: color }} />
    </div>
  );
}
export function Cronometro({ tiempo, ahora }: { tiempo: Tiempo; ahora: number }) {
  if (!tiempo) return null;
  const s = Math.max(0, Math.floor((ahora - new Date(tiempo.desde).getTime()) / 1000));
  const tarde = s / 60 > tiempo.eta_max;
  return <span className={`num font-bold ${tarde ? "text-pomodoro" : ""}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}<span className="font-normal text-oregano"> / {tiempo.eta_min ?? "?"}–{tiempo.eta_max} min</span></span>;
}
