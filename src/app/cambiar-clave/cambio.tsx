"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/cliente";

export function CambioClave({ obligatorio }: { obligatorio: boolean }) {
  const [actual, setActual] = useState(""), [nueva, setNueva] = useState(""), [repetir, setRepetir] = useState("");
  const [error, setError] = useState<string | null>(null), [ok, setOk] = useState(false), [ocupado, setOcupado] = useState(false);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (nueva !== repetir) return setError("La nueva contraseña no coincide en los dos campos.");
    setOcupado(true);
    try { await api("/api/sesion/clave", { actual, nueva }); setOk(true); setTimeout(() => (window.location.href = "/ingresar"), 1500); }
    catch (x) { setError((x as Error).message); } finally { setOcupado(false); }
  };
  return (
    <main className="min-h-dvh flex items-center justify-center p-6">
      <form onSubmit={enviar} className="w-full max-w-sm bg-papel rounded-2xl border border-linea p-6">
        <h1 className="condensada uppercase text-[2.6rem] mb-1">Cambiar contraseña</h1>
        <p className="text-oregano mb-5">{obligatorio ? "Tu contraseña es temporal: crea una propia para continuar." : "Al cambiarla se cierran tus otras sesiones."} Mínimo 12 caracteres, con letras y números.</p>
        {[["Contraseña actual", actual, setActual, "current-password"], ["Nueva contraseña", nueva, setNueva, "new-password"], ["Repite la nueva", repetir, setRepetir, "new-password"]].map(([t, v, s, ac], i) => (
          <div key={i} className="mb-4">
            <label htmlFor={`c${i}`} className="block text-[14px] font-semibold mb-1">{t as string}</label>
            <input id={`c${i}`} type="password" required autoComplete={ac as string} className="entrada" value={v as string} onChange={(e) => (s as (x: string) => void)(e.target.value)} />
          </div>
        ))}
        {error && <p role="alert" className="mb-4 rounded-lg bg-pomodoro-claro text-pomodoro px-3 py-2 text-[14px]">{error}</p>}
        {ok && <p role="status" className="mb-4 rounded-lg bg-albahaca-claro text-albahaca-2 px-3 py-2 text-[14px]">Contraseña cambiada. Vuelve a ingresar.</p>}
        <button disabled={ocupado || ok} className="w-full min-h-12 rounded-lg bg-albahaca text-white font-semibold disabled:opacity-60">Cambiar contraseña</button>
        {!obligatorio && <Link href="/" className="block text-center mt-4 underline text-carbon-2">Volver</Link>}
      </form>
    </main>
  );
}
