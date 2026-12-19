"use client";
// Componentes de interfaz compartidos. Cada botón ejecuta una acción real; mientras trabaja se bloquea
// (evita dobles cobros o dobles comandas por doble toque) y los errores del servidor se muestran tal cual.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { CANAL, MODALIDAD, ESTADO, PAGO, FISCAL, hora } from "@/lib/etiquetas";

type Tono = "neutro" | "albahaca" | "brasa" | "ambar" | "pomodoro" | "cielo" | "carbon";
const TONOS: Record<Tono, string> = {
  neutro: "bg-harina-2 text-carbon-2", albahaca: "bg-albahaca-claro text-albahaca-2", brasa: "bg-brasa-claro text-[#8a3412]",
  ambar: "bg-ambar-claro text-[#6e4708]", pomodoro: "bg-pomodoro-claro text-tomate-2", cielo: "bg-cielo-claro text-cielo", carbon: "bg-carbon text-papel",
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
          <div key={a.id} role={a.tipo === "error" ? "alert" : "status"} className={`flex gap-3 items-start rounded-[14px] pl-3 pr-4 py-3 shadow-[0_18px_40px_-18px_rgb(33_29_25/.7)] text-[15px] bg-carbon text-papel border-l-[6px] ${a.tipo === "error" ? "border-brasa-viva" : "border-[#7fb08f]"}`}>
            <Icono nombre={a.tipo === "error" ? "alerta" : "ok"} className="mt-0.5 shrink-0" />
            <span><span className="sr-only">{a.tipo === "error" ? "Error: " : "Listo: "}</span>{a.texto}</span>
          </div>
        ))}
      </div>
    </CtxAvisos.Provider>
  );
}

// ── Botón ──
type PropsBoton = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  variante?: "primario" | "secundario" | "peligro" | "fantasma" | "brasa" | "listo"; grande?: boolean;
  onClick?: () => unknown | Promise<unknown>; exito?: string;
};
export function Boton({ variante = "secundario", grande, onClick, exito, className = "", children, disabled, type = "button", ...r }: PropsBoton) {
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAvisos();
  const estilos = {
    primario: "bg-tomate text-white hover:bg-tomate-2 border-transparent shadow-[inset_0_-2px_0_rgb(0_0_0/.18)]",
    brasa: "bg-brasa text-white hover:bg-[#8e3615] border-transparent shadow-[inset_0_-2px_0_rgb(0_0_0/.18)]",
    listo: "bg-albahaca text-white hover:bg-albahaca-2 border-transparent shadow-[inset_0_-2px_0_rgb(0_0_0/.18)]",
    secundario: "bg-papel text-carbon border-linea hover:border-carbon hover:bg-white",
    peligro: "bg-papel text-tomate-2 border-tomate/50 hover:bg-tomate-claro",
    fantasma: "bg-transparent text-carbon-2 border-transparent hover:bg-harina-2",
  }[variante];
  return (
    <button type={type} {...r} disabled={disabled || ocupado} aria-busy={ocupado || undefined}
      onClick={onClick ? async () => {
        if (ocupado) return;
        setOcupado(true);
        try { await onClick(); if (exito) avisar(exito); } catch (e) { avisar((e as Error).message, "error"); } finally { setOcupado(false); }
      } : undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] border font-semibold transition-[background-color,border-color,transform] active:translate-y-px disabled:opacity-50 disabled:cursor-not-allowed ${grande ? "min-h-14 px-4 text-[17px] whitespace-nowrap" : "min-h-11 px-4 text-[15px]"} ${estilos} ${className}`}>
      {ocupado ? <span className="latido">Procesando…</span> : children}
    </button>
  );
}

// ── Estructura ──
export function Encabezado({ titulo, descripcion, acciones }: { titulo: string; descripcion?: React.ReactNode; acciones?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 mb-6 pb-4 border-b border-masa">
      <div className="min-w-0">
        <h1 className="condensada uppercase">{titulo}</h1>
        {descripcion && <p className="text-oregano mt-2 max-w-[70ch]">{descripcion}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </header>
  );
}

export function Panel({ titulo, acciones, children, className = "", sinRelleno }: { titulo?: React.ReactNode; acciones?: React.ReactNode; children: React.ReactNode; className?: string; sinRelleno?: boolean }) {
  return (
    <section className={`bg-papel rounded-[16px] border border-linea shadow-[0_1px_0_rgb(255_255_255/.8)_inset,0_10px_24px_-22px_rgb(33_29_25/.6)] ${className}`}>
      {(titulo || acciones) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-2">
          {titulo && <h2 className="font-bold text-[16px] tracking-[-0.005em]">{titulo}</h2>}
          {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
        </div>
      )}
      <div className={sinRelleno ? "" : "px-4 pb-4 pt-1"}>{children}</div>
    </section>
  );
}

export function Insignia({ tono = "neutro", children, className = "" }: { tono?: Tono; children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap ${TONOS[tono]} ${className}`}><span aria-hidden="true" className={`size-1.5 shrink-0 ${tono === "pomodoro" ? "rotate-45 rounded-[1px]" : tono === "ambar" || tono === "brasa" ? "rounded-[1px]" : "rounded-full"} bg-current opacity-80`} />{children}</span>;
}

const TONO_CANAL: Record<string, Tono> = { mostrador: "carbon", whatsapp: "albahaca", pedidosya: "pomodoro", ubereats: "cielo" };
export const InsigniaCanal = ({ canal }: { canal: string }) => <Insignia tono={TONO_CANAL[canal] ?? "neutro"}>{CANAL[canal] ?? canal}</Insignia>;
export const InsigniaModalidad = ({ modalidad, mesa }: { modalidad: string; mesa?: string | null }) =>
  <Insignia tono="ambar">{MODALIDAD[modalidad] ?? modalidad}{modalidad === "servir" && mesa ? ` · mesa ${mesa}` : ""}</Insignia>;
const TONO_ESTADO: Record<string, Tono> = { recibido: "cielo", pendiente_pago: "ambar", confirmado: "cielo", en_preparacion: "brasa", en_horno: "brasa", listo: "albahaca", en_camino: "cielo", finalizado: "neutro", cancelado: "pomodoro" };
export const InsigniaEstado = ({ estado }: { estado: string }) => <Insignia tono={TONO_ESTADO[estado] ?? "neutro"}>{ESTADO[estado] ?? estado}</Insignia>;
const TONO_PAGO: Record<string, Tono> = { pendiente: "ambar", por_verificar: "brasa", pagado: "albahaca", pagado_plataforma: "albahaca", reembolsado: "neutro", rechazado: "pomodoro" };
export const InsigniaPago = ({ estado }: { estado: string }) => <Insignia tono={TONO_PAGO[estado] ?? "neutro"}>{PAGO[estado] ?? estado}</Insignia>;
const TONO_FISCAL: Record<string, Tono> = { pendiente: "ambar", emitido: "cielo", autorizado: "albahaca", simulado: "ambar", no_requerido: "neutro", rechazado: "pomodoro", incidencia: "pomodoro", no_aplica: "neutro" };
export const InsigniaFiscal = ({ estado }: { estado: string }) => <Insignia tono={TONO_FISCAL[estado] ?? "neutro"}>{FISCAL[estado] ?? estado}</Insignia>;

export function Vacio({ titulo, texto, accion }: { titulo: string; texto?: string; accion?: React.ReactNode }) {
  return (
    <div className="text-center py-10 px-4">
      <svg aria-hidden="true" width="56" height="40" viewBox="0 0 56 40" className="mx-auto mb-3 text-masa"><path d="M4 38a24 24 0 0 1 48 0z" fill="currentColor" /><path d="M16 38a12 12 0 0 1 24 0z" fill="var(--color-harina)" /></svg>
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
    <div role="alert" className="rounded-[14px] border border-tomate/40 bg-tomate-claro text-tomate-2 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <span className="flex items-start gap-2"><Icono nombre="alerta" className="mt-0.5 shrink-0" /><span><strong>No se pudo cargar.</strong> {error}</span></span>{reintentar && <Boton onClick={reintentar}>Reintentar</Boton>}
    </div>
  );
}
export function Nota({ tono = "ambar", children }: { tono?: Tono; children: React.ReactNode }) {
  return <div className={`rounded-[10px] px-3 py-2 text-[14px] ${TONOS[tono]}`}>{children}</div>;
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
  // El cierre lo decide el estado de React. Escape llega por «cancel» (síncrono): el evento «close» nativo es asíncrono
  // y, si se usaba para avisar, llegaba tarde y deshacía una reapertura inmediata (AHP-003, prueba de teclado del POS).
  const cerrandoNosotros = useRef(false);
  // Foco de vuelta al control que abrió el diálogo, en el acto (antes de que React desmonte el diálogo): así un Enter
  // inmediato sobre ese control vuelve a funcionar.
  const previo = useRef<HTMLElement | null>(null);
  const cerrarNativo = () => {
    const d = ref.current;
    if (d?.open) { cerrandoNosotros.current = true; d.close(); }
    const p = previo.current; previo.current = null;
    if (p?.isConnected && (document.activeElement === document.body || !document.activeElement || d?.contains(document.activeElement))) p.focus();
  };
  const cerrar = () => { cerrarNativo(); alCerrar(); };
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (abierto && !d.open) { previo.current = document.activeElement as HTMLElement | null; d.showModal(); }
    if (!abierto && d.open) cerrarNativo();
  }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); cerrar(); }} onClose={() => { if (cerrandoNosotros.current) cerrandoNosotros.current = false; else cerrar(); }} aria-label={titulo} className={`w-[calc(100%-2rem)] ${ancho} rounded-[18px] p-0 bg-papel text-carbon m-auto shadow-[0_40px_80px_-30px_rgb(33_29_25/.6)]`}>
      {abierto && (
        <div className="p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <h2 className="condensada text-[1.9rem] uppercase">{titulo}</h2>
            <button onClick={cerrar} className="min-h-11 min-w-11 rounded-lg hover:bg-harina-2 text-xl" aria-label="Cerrar">×</button>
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
    <div role="tablist" aria-label={etiqueta} className="flex gap-1 overflow-x-auto rounded-full bg-harina-2 p-1 mb-4 w-full md:w-fit max-w-full">
      {opciones.map((o) => (
        <button key={o.valor} role="tab" aria-selected={valor === o.valor} onClick={() => alCambiar(o.valor)}
          className={`min-h-10 px-4 rounded-full text-[14px] font-semibold whitespace-nowrap ${valor === o.valor ? "bg-carbon text-papel" : "text-carbon-2 hover:text-carbon hover:bg-papel/60"}`}>
          {o.texto}{o.cuenta != null && <span className={`ml-1.5 num ${valor === o.valor ? "text-masa" : "text-oregano"}`}>{o.cuenta}</span>}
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
  const color = !activo ? "var(--color-albahaca)" : min > tiempo.eta_max ? "var(--color-tomate)" : frac > 0.66 ? "var(--color-brasa-viva)" : frac > 0.4 ? "#c8901f" : "var(--color-albahaca)";
  return (
    <div className="calor" role="progressbar" aria-label="Tiempo de cocina" aria-valuemin={0} aria-valuemax={tiempo.eta_max} aria-valuenow={Math.floor(min)}>
      <span style={{ width: `${Math.max(4, frac * 100)}%`, background: color }} />
    </div>
  );
}
/** Horas del pedido: creación, paso a preparación (comanda emitida) y entrada al horno. Solo muestra las que ya ocurrieron. */
export function HorasPedido({ creado, preparacion, horno, className = "" }: { creado?: string | null; preparacion?: string | null; horno?: string | null; className?: string }) {
  const marcas = ([["Creado", creado], ["Preparación", preparacion], ["Horno", horno]] as const).filter(([, v]) => v);
  if (!marcas.length) return null;
  return (
    <p className={`text-[13px] text-carbon-2 flex flex-wrap gap-x-3 gap-y-0.5 ${className}`} aria-label="Horas del pedido">
      {marcas.map(([t, v]) => <span key={t}>{t} <time className="num font-semibold text-carbon" dateTime={String(v)}>{hora(v)}</time></span>)}
    </p>
  );
}

export function Cronometro({ tiempo, ahora }: { tiempo: Tiempo; ahora: number }) {
  if (!tiempo) return null;
  const s = Math.max(0, Math.floor((ahora - new Date(tiempo.desde).getTime()) / 1000));
  const tarde = s / 60 > tiempo.eta_max;
  return <span className={`num font-bold ${tarde ? "text-pomodoro" : ""}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}<span className="font-normal text-oregano"> / {tiempo.eta_min ?? "?"}–{tiempo.eta_max} min</span></span>;
}

// ── Iconografía propia (trazo 1.75, esquinas redondeadas, 20×20). Ningún paquete externo. ──
const TRAZOS: Record<string, string> = {
  ok: "M4 10.5l4 4 8-9",
  alerta: "M10 3.5l7.5 13h-15zM10 8.5v3.5M10 14.6v.1",
  reloj: "M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM10 6v4.2l2.8 1.8",
  llama: "M10 17c-3.2 0-5.2-2.2-5.2-5 0-3.4 3-4.9 3.6-8 2.4 1.6 3.4 3.4 3.4 5 .9-.5 1.5-1.4 1.6-2.4 1.5 1.3 2.8 3.2 2.8 5.4 0 2.8-2.2 5-6.2 5z",
  horno: "M3 16.5h14M4.5 16.5V10a5.5 5.5 0 0 1 11 0v6.5M7.5 16.5V11.5a2.5 2.5 0 0 1 5 0v5",
  bolsa: "M5 7h10l-.8 10H5.8zM7.5 7V5.5a2.5 2.5 0 0 1 5 0V7",
  moto: "M5 15a2 2 0 1 0 0-.01M15 15a2 2 0 1 0 0-.01M7 15h6l-2-5H8M13 10l2 5M11 6h2.5l1 4",
  mesa: "M3 8h14M5 8v8M15 8v8M8 8v3h4V8",
  mano: "M6 11V6.5a1.2 1.2 0 0 1 2.4 0V10M8.4 9.5V5a1.2 1.2 0 0 1 2.4 0v4.5M10.8 9.5V6a1.2 1.2 0 0 1 2.4 0v5c0 3-1.8 5.5-4.6 5.5-2.2 0-3.4-1.2-4.6-3.4l-1-1.8a1.1 1.1 0 0 1 1.9-1.1L6 11",
  impresora: "M6 8V3.5h8V8M6 14H4.5a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H14M6 12h8v5H6z",
  senal: "M3.5 8a9 9 0 0 1 13 0M6 10.8a5.5 5.5 0 0 1 8 0M8.6 13.4a1.9 1.9 0 0 1 2.8 0",
  pantalla: "M3.5 7V3.5H7M13 3.5h3.5V7M16.5 13v3.5H13M7 16.5H3.5V13",
  buscar: "M9 3.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11zM13 13l3.5 3.5",
  candado: "M5.5 9h9v7.5h-9zM7.5 9V6.5a2.5 2.5 0 0 1 5 0V9",
};
export function Icono({ nombre, className = "", tam = 20 }: { nombre: keyof typeof TRAZOS | string; className?: string; tam?: number }) {
  return <svg aria-hidden="true" width={tam} height={tam} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}><path d={TRAZOS[nombre] ?? ""} /></svg>;
}
