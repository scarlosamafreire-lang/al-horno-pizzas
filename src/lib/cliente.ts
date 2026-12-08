"use client";
// Acceso a la API desde el navegador: cabecera anti-CSRF, errores legibles y datos en vivo (SSE + consulta periódica).
import { useCallback, useEffect, useRef, useState } from "react";

export class ErrorApi extends Error { constructor(m: string, public codigo: string, public estado: number) { super(m); } }

export async function api<T = unknown>(url: string, cuerpo?: unknown, metodo?: string): Promise<T> {
  const r = await fetch(url, {
    method: metodo ?? (cuerpo === undefined ? "GET" : "POST"), credentials: "same-origin", cache: "no-store",
    headers: { "x-ahp": "1", ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  if (r.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/sesion")) { window.location.href = "/ingresar?vencida=1"; }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(d.error ?? `Error ${r.status}`, d.codigo ?? "HTTP", r.status);
  return d as T;
}

/** Un solo EventSource por pestaña, compartido por todos los componentes. */
type Oyente = () => void;
const oyentes = new Set<Oyente>();
let fuente: EventSource | null = null;
let estadoVivo: "conectado" | "reconectando" = "reconectando";
const oyentesEstado = new Set<(e: typeof estadoVivo) => void>();
function asegurarFuente() {
  if (fuente || typeof window === "undefined") return;
  fuente = new EventSource("/api/eventos");
  fuente.addEventListener("pedido", () => oyentes.forEach((o) => o()));
  fuente.onopen = () => { estadoVivo = "conectado"; oyentesEstado.forEach((o) => o(estadoVivo)); };
  fuente.onerror = () => { estadoVivo = "reconectando"; oyentesEstado.forEach((o) => o(estadoVivo)); };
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
