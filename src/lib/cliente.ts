"use client";
// Acceso a la API desde el navegador: cabecera anti-CSRF, errores legibles y datos en vivo (SSE + consulta periódica).
import { useCallback, useEffect, useRef, useState } from "react";

export class ErrorApi extends Error { constructor(m: string, public codigo: string, public estado: number) { super(m); } }

/** Lo registra el diálogo global de confirmación de contraseña (acciones sensibles). */
let pedirClave: ((motivo: string) => Promise<boolean>) | null = null;
export function registrarReautenticacion(f: typeof pedirClave) { pedirClave = f; return () => { if (pedirClave === f) pedirClave = null; }; }

export async function api<T = unknown>(url: string, cuerpo?: unknown, metodo?: string, reintento = false): Promise<T> {
  const r = await fetch(url, {
    method: metodo ?? (cuerpo === undefined ? "GET" : "POST"), credentials: "same-origin", cache: "no-store",
    headers: { "x-ahp": "1", ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && d.codigo === "REAUTENTICAR" && !reintento && pedirClave && !url.startsWith("/api/sesion")) {
    if (await pedirClave(d.error ?? "Confirma tu contraseña.")) return api<T>(url, cuerpo, metodo, true);
    throw new ErrorApi("Acción cancelada: no se confirmó la contraseña.", "REAUTENTICAR", 401);
  }
  if (r.status === 401 && d.codigo !== "REAUTENTICAR" && typeof window !== "undefined" && !url.startsWith("/api/sesion")) { window.location.href = "/ingresar?vencida=1"; }
  if (!r.ok) throw new ErrorApi(d.error ?? `Error ${r.status}`, d.codigo ?? "HTTP", r.status);
  return d as T;
}

/** Bloqueo rápido del dispositivo: revoca la sesión en el servidor y vuelve al ingreso. */
export async function bloquearPantalla() {
  await fetch("/api/sesion", { method: "POST", headers: { "x-ahp": "1", "Content-Type": "application/json" }, body: JSON.stringify({ accion: "bloquear" }) }).catch(() => null);
  window.location.href = "/ingresar?bloqueada=1";
}

/** Avisa al servidor de que hay una persona usando la pantalla (teclado, toque o clic), como mucho una vez por minuto.
 * Los refrescos automáticos NO cuentan como actividad: así vence la sesión de un equipo compartido olvidado. */
export function useLatidoActividad() {
  useEffect(() => {
    let ultimo = 0;
    const marcar = () => {
      const ahora = Date.now();
      if (ahora - ultimo < 60_000) return;
      ultimo = ahora;
      void fetch("/api/sesion", { method: "POST", headers: { "x-ahp": "1", "Content-Type": "application/json" }, body: JSON.stringify({ accion: "actividad" }) })
        .then((r) => { if (r.status === 401) window.location.href = "/ingresar?vencida=1"; }).catch(() => null);
    };
    const ev = ["pointerdown", "keydown"] as const;
    ev.forEach((e) => window.addEventListener(e, marcar, { passive: true }));
    return () => ev.forEach((e) => window.removeEventListener(e, marcar));
  }, []);
}

/** Un solo EventSource por pestaña, compartido por todos los componentes.
 * Conectividad (AHP-003 §5): una caída de red sin cierre TCP deja el flujo «abierto» sin error, así que:
 *  - el servidor manda un evento «latido» cada 20 s y aquí se vigila: 45 s sin mensajes ⇒ se da por caída y se reconecta;
 *  - los eventos del navegador «offline»/«online» se atienden en el acto;
 *  - al reconectar se avisa a todas las pantallas para que recarguen y se pongan al día con lo ocurrido durante el corte;
 *  - si el navegador da el flujo por cerrado (readyState CLOSED) se reintenta a los 3 s. */
type Oyente = () => void;
const oyentes = new Set<Oyente>();
let fuente: EventSource | null = null;
let estadoVivo: "conectado" | "reconectando" = "reconectando";
let ultimoMensaje = 0, yaConecto = false, vigilando = false;
const oyentesEstado = new Set<(e: typeof estadoVivo) => void>();
const fijarEstado = (e: typeof estadoVivo) => { if (estadoVivo !== e) { estadoVivo = e; oyentesEstado.forEach((o) => o(e)); } };
function reiniciarFuente() { fuente?.close(); fuente = null; fijarEstado("reconectando"); asegurarFuente(); }
function asegurarFuente() {
  if (fuente || typeof window === "undefined") return;
  const f = new EventSource("/api/eventos");
  fuente = f;
  ultimoMensaje = Date.now();
  f.addEventListener("pedido", () => { ultimoMensaje = Date.now(); oyentes.forEach((o) => o()); });
  f.addEventListener("latido", () => { ultimoMensaje = Date.now(); });
  f.addEventListener("sesion", () => { f.close(); fuente = null; window.location.href = "/ingresar?vencida=1"; });
  f.onopen = () => {
    ultimoMensaje = Date.now();
    fijarEstado("conectado");
    if (yaConecto) oyentes.forEach((o) => o()); // reconexión: ponerse al día
    yaConecto = true;
  };
  f.onerror = () => {
    if (fuente !== f) return;
    fijarEstado("reconectando");
    if (f.readyState === EventSource.CLOSED) setTimeout(() => { if (fuente === f) reiniciarFuente(); }, 3000);
  };
  if (!vigilando) {
    vigilando = true;
    window.addEventListener("offline", () => { fuente?.close(); fuente = null; fijarEstado("reconectando"); });
    window.addEventListener("online", () => reiniciarFuente());
    setInterval(() => { if (fuente && Date.now() - ultimoMensaje > 45_000) reiniciarFuente(); }, 10_000);
  }
}

export function useEstadoVivo() {
  const [e, setE] = useState(estadoVivo);
  useEffect(() => { asegurarFuente(); oyentesEstado.add(setE); return () => { oyentesEstado.delete(setE); }; }, []);
  return e;
}

/** Carga datos; se refresca al recibir un cambio de pedido (si `vivo`) y cada `intervalo` ms como respaldo. */
export function useDatos<T>(url: string | null, opciones: { vivo?: boolean; intervalo?: number } = {}) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const vigente = useRef(url);
  vigente.current = url;
  const recargar = useCallback(async () => {
    if (!url) return;
    try { const d = await api<T>(url); if (vigente.current === url) { setDatos(d); setError(null); } }
    catch (e) { if (vigente.current === url) setError((e as Error).message); }
    finally { if (vigente.current === url) setCargando(false); }
  }, [url]);
  useEffect(() => { setCargando(true); void recargar(); }, [recargar]);
  useEffect(() => {
    const t = opciones.intervalo ? setInterval(() => { if (!document.hidden) void recargar(); }, opciones.intervalo) : null;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const o = () => { if (espera) clearTimeout(espera); espera = setTimeout(() => void recargar(), 250); };
    if (opciones.vivo) { asegurarFuente(); oyentes.add(o); }
    return () => { if (t) clearInterval(t); if (espera) clearTimeout(espera); oyentes.delete(o); };
  }, [recargar, opciones.vivo, opciones.intervalo]);
  return { datos, error, cargando, recargar };
}

/** Reloj de pantalla para cronómetros (un tick por segundo, compartido). */
export function useAhora(ms = 1000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return ahora;
}

export const claveUnica = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
