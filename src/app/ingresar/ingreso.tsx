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
    <main className="min-h-dvh grid md:grid-cols-[1.05fr_1fr]">
      <div className="riel relative overflow-hidden hidden md:flex flex-col justify-between bg-carbon text-papel p-10 lg:p-14 bg-[radial-gradient(70%_55%_at_50%_100%,rgb(217_90_40/.45),transparent_70%)]">
        <p className="text-[13px] font-semibold tracking-[0.14em] text-[#cfc3b3]">PIZZERÍA · SISTEMA INTERNO</p>
        <div>
          <h2 className="condensada uppercase text-[clamp(4rem,2rem+5vw,7.5rem)] leading-[.86]">Fuego<br />&amp; masa</h2>
          <p className="mt-5 text-[#e9dfd0] max-w-[36ch] text-[17px]">Pedidos, cocina, caja y recetas de Al Horno en un solo lugar.</p>
        </div>
        <svg viewBox="0 0 480 220" className="w-full max-w-lg -mb-10 lg:-mb-14" aria-hidden="true">
          <path d="M20 220V130a220 120 0 0 1 440 0v90z" fill="#2e2823" />
          <path d="M70 220v-74a170 96 0 0 1 340 0v74z" fill="#3b332c" />
          <path d="M150 220v-50a90 60 0 0 1 180 0v50z" fill="#14110f" />
          <path d="M175 220c0-30 22-34 40-62 6 18 18 22 25 4 10 22 40 30 40 58z" fill="#d95a28" />
          <path d="M205 220c0-18 12-22 22-38 6 14 26 20 26 38z" fill="#f2a15f" />
          {[60, 110, 160, 210, 260, 310, 360, 410].map((x, i) => <rect key={x} x={x - 22} y={i % 2 ? 98 : 108} width="44" height="14" rx="3" fill="#4a3f36" opacity=".6" />)}
        </svg>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={enviar} className="w-full max-w-sm" aria-describedby={error ? "error-ingreso" : undefined}>
          <div className="md:hidden mb-8 flex items-center gap-3">
            <svg width="44" height="44" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#a52d25" /><path d="M12 50V34a20 20 0 0 1 40 0v16z" fill="#211d19" /><path d="M20 50v-9a12 12 0 0 1 24 0v9z" fill="#d95a28" /><rect x="8" y="49" width="48" height="5" rx="2.5" fill="#f7f1e7" /></svg>
            <span className="condensada text-[2rem] uppercase">Al Horno</span>
          </div>
          <h1 className="condensada uppercase text-[2.8rem] mb-1">Ingresar</h1>
          <p className="text-oregano mb-7">Usa la cuenta que te asignó la propietaria.</p>
          {vencida && !error && <p role="status" className="mb-4 rounded-[10px] bg-ambar-claro px-3 py-2 text-[14px]">Tu sesión terminó. Vuelve a ingresar.</p>}
          <label className="block text-[14px] font-semibold mb-1" htmlFor="email">Correo</label>
          <input id="email" type="email" autoComplete="username" required className="entrada mb-4" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="block text-[14px] font-semibold mb-1" htmlFor="clave">Contraseña</label>
          <input id="clave" type="password" autoComplete="current-password" required className="entrada mb-5" value={clave} onChange={(e) => setClave(e.target.value)} />
          {error && <p id="error-ingreso" role="alert" className="mb-4 rounded-[10px] bg-tomate-claro text-tomate-2 px-3 py-2 text-[14px]"><strong>No se pudo ingresar.</strong> {error}</p>}
          <button disabled={ocupado} className="w-full min-h-13 py-3 rounded-[10px] bg-tomate text-white text-[17px] font-semibold hover:bg-tomate-2 disabled:opacity-60 shadow-[inset_0_-2px_0_rgb(0_0_0/.18)]">{ocupado ? "Ingresando…" : "Ingresar"}</button>
          {demo && (
            <div className="mt-8 rounded-[14px] border border-dashed border-linea p-4 text-[14px]">
              <p className="font-semibold">Solo en este equipo de desarrollo</p>
              <p className="text-oregano mb-2">Completa los datos de una cuenta ficticia. La contraseña no se muestra en pantalla.</p>
              <div className="flex flex-wrap gap-1.5">
                {CUENTAS.map(([c, r]) => (
                  <button key={c} type="button" onClick={() => { setEmail(`${c}@demo.alhorno.test`); setClave("PruebaLocal-2026"); }}
                    className="rounded-full bg-harina-2 px-3 py-1.5 hover:bg-masa">{r}</button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
