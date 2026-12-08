"use client";
// Diálogo global para confirmar la contraseña antes de una acción sensible (AHP-003 §2).
// La API responde REAUTENTICAR; `api()` abre este diálogo, confirma en el servidor y repite la acción una sola vez.
import { useEffect, useRef, useState } from "react";
import { registrarReautenticacion } from "@/lib/cliente";

export function DialogoReautenticacion() {
  const ref = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const [motivo, setMotivo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => registrarReautenticacion((m) => new Promise<boolean>((res) => {
    resolver.current = res; setMotivo(m); setClave(""); setError(null); ref.current?.showModal();
  })), []);

  const terminar = (ok: boolean) => { ref.current?.close(); resolver.current?.(ok); resolver.current = null; };
  const confirmar = async (e: React.FormEvent) => {
    e.preventDefault(); setEnviando(true); setError(null);
    const r = await fetch("/api/sesion", { method: "POST", headers: { "x-ahp": "1", "Content-Type": "application/json" }, body: JSON.stringify({ accion: "reautenticar", clave }) }).catch(() => null);
    setEnviando(false);
    if (r?.ok) return terminar(true);
    const d = await r?.json().catch(() => ({})) ?? {};
    if (r?.status === 401 && d.codigo === "NO_AUTENTICADO") { window.location.href = "/ingresar?vencida=1"; return; }
    setError(d.error ?? "No se pudo confirmar. Revisa la conexión.");
  };

  return (
    <dialog ref={ref} aria-labelledby="reaut-titulo" onCancel={(e) => { e.preventDefault(); terminar(false); }} className="dialogo">
      <form onSubmit={confirmar} className="flex flex-col gap-4 p-6 w-[min(92vw,26rem)]">
        <h2 id="reaut-titulo" className="titulo-seccion">Confirma que eres tú</h2>
        <p className="text-tinta-2">{motivo} La confirmación vale cinco minutos en este dispositivo.</p>
        <label className="campo">
          <span>Tu contraseña</span>
          <input type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} autoFocus />
        </label>
        {error && <p role="alert" className="aviso-error">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-fantasma" onClick={() => terminar(false)}>Cancelar</button>
          <button type="submit" className="btn btn-primario" disabled={enviando || !clave}>{enviando ? "Confirmando…" : "Confirmar"}</button>
        </div>
      </form>
    </dialog>
  );
}
