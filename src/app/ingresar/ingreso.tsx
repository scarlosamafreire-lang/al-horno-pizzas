"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/cliente";

const CUENTAS = [["propietaria", "Propietaria"], ["admin", "Administración"], ["caja", "Caja"], ["cocina", "Cocina"], ["despacho", "Despacho"], ["consulta", "Consulta"]] as const;

export function Ingreso({ demo }: { demo: boolean }) {
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const vencida = useSearchParams().get("vencida");
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true); setError(null);
    try { await api("/api/sesion", { email, clave }); window.location.href = "/"; }
    catch (x) { setError((x as Error).message); setOcupado(false); }
  };
  return (
    <main className="min-h-dvh grid md:grid-cols-[1.1fr_1fr]">
      <div className="hidden md:flex flex-col justify-between bg-albahaca text-papel p-10">
        <svg viewBox="0 0 400 260" className="w-full max-w-md" aria-hidden="true">
          <path d="M40 240a160 160 0 0 1 320 0z" fill="#24492f" />
          <path d="M90 240a110 110 0 0 1 220 0z" fill="#1c3a25" />
          <path d="M140 240a60 60 0 0 1 120 0z" fill="#e0561c" />
          <path d="M165 240a35 35 0 0 1 70 0z" fill="#f2a15f" />
        </svg>
        <div>
          <p className="condensada text-5xl font-bold leading-none">Al Horno</p>
          <p className="mt-3 text-albahaca-claro max-w-[38ch]">Pedidos, cocina, caja y recetas de la pizzería en un solo lugar.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={enviar} className="w-full max-w-sm" aria-describedby={error ? "error-ingreso" : undefined}>
          <h1 className="condensada text-3xl font-bold mb-1">Ingresar</h1>
          <p className="text-oregano mb-6">Usa la cuenta que te asignó la propietaria.</p>
          {vencida && !error && <p className="mb-4 rounded-lg bg-ambar-claro px-3 py-2 text-[14px]">Tu sesión terminó. Vuelve a ingresar.</p>}
          <label className="block text-[14px] font-semibold mb-1" htmlFor="email">Correo</label>
          <input id="email" type="email" autoComplete="username" required className="entrada mb-4" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="block text-[14px] font-semibold mb-1" htmlFor="clave">Contraseña</label>
          <input id="clave" type="password" autoComplete="current-password" required className="entrada mb-4" value={clave} onChange={(e) => setClave(e.target.value)} />
          {error && <p id="error-ingreso" role="alert" className="mb-4 rounded-lg bg-pomodoro-claro text-pomodoro px-3 py-2 text-[14px]">{error}</p>}
          <button disabled={ocupado} className="w-full min-h-12 rounded-lg bg-albahaca text-white font-semibold hover:bg-albahaca-2 disabled:opacity-60">{ocupado ? "Ingresando…" : "Ingresar"}</button>
          {demo && (
            <div className="mt-8 rounded-xl border border-dashed border-linea p-4 text-[14px]">
              <p className="font-semibold">Vista previa con datos ficticios</p>
              <p className="text-oregano mb-2">Contraseña de todas las cuentas: <span className="num font-semibold text-carbon">PruebaLocal-2026</span></p>
              <div className="flex flex-wrap gap-1.5">
                {CUENTAS.map(([c, r]) => (
                  <button key={c} type="button" onClick={() => { setEmail(`${c}@demo.alhorno.test`); setClave("PruebaLocal-2026"); }}
                    className="rounded-md bg-harina-2 px-2.5 py-1.5 hover:bg-linea">{r}</button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
