"use client";
// Marco del backoffice: navegación por rol (barra lateral en escritorio/tableta, menú y accesos rápidos en móvil),
// estado de la conexión en vivo y sesión.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { api, useEstadoVivo, bloquearPantalla, useLatidoActividad } from "@/lib/cliente";
import { DialogoReautenticacion } from "./reautenticacion";
import { ROL } from "@/lib/etiquetas";
import { ProveedorAvisos } from "./ui";

type Seccion = { ruta: string; titulo: string; grupo: string };
type Usuario = { nombre: string; rol: string; permisos: string[] };
const CtxUsuario = createContext<Usuario>({ nombre: "", rol: "consulta", permisos: [] });
export const useUsuario = () => useContext(CtxUsuario);
export const usePuede = () => { const u = useUsuario(); return (p: string) => u.permisos.includes(p); };

function Logo() {
  return (
    <span className="flex items-center gap-2">
      <svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#a52d25" /><path d="M12 50V34a20 20 0 0 1 40 0v16z" fill="#211d19" /><path d="M20 50v-9a12 12 0 0 1 24 0v9z" fill="#d95a28" /><path d="M26 50c0-6 3-7 6-12 3 5 6 6 6 12z" fill="#f7f1e7" /><rect x="8" y="49" width="48" height="5" rx="2.5" fill="#f7f1e7" /></svg>
      <span className="leading-none"><span className="condensada block text-[1.55rem] uppercase tracking-[0.02em]">Al Horno</span><span className="block text-[11px] font-semibold tracking-[0.14em] opacity-70 mt-0.5">FUEGO &amp; MASA</span></span>
    </span>
  );
}

export function Marco({ usuario, secciones, children }: { usuario: Usuario; secciones: Seccion[]; children: React.ReactNode }) {
  const ruta = usePathname();
  const router = useRouter();
  const vivo = useEstadoVivo();
  useLatidoActividad();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [ruta]);
  const grupos = [...new Set(secciones.map((s) => s.grupo))];
  const salir = async () => { await api("/api/sesion", undefined, "DELETE").catch(() => {}); router.replace("/ingresar"); };
  const enlace = (s: Seccion) => {
    const activa = ruta === s.ruta || ruta.startsWith(s.ruta + "/");
    return <Link key={s.ruta} href={s.ruta} aria-current={activa ? "page" : undefined}
      className={`relative block rounded-[10px] px-3 py-2 text-[15px] transition-colors ${activa ? "bg-papel text-carbon font-semibold before:absolute before:-left-3 before:top-2 before:bottom-2 before:w-1 before:rounded-r before:bg-brasa-viva" : "text-[#e9dfd0] hover:bg-white/10 hover:text-white"}`}>{s.titulo}</Link>;
  };
  const nav = (
    <nav aria-label="Secciones" className="flex flex-col gap-4">
      {grupos.map((g) => (
        <div key={g}>
          <p className="px-3 pb-1 text-[12px] font-semibold tracking-[0.08em] text-[#b9ab98]">{g}</p>
          <div className="flex flex-col gap-0.5">{secciones.filter((s) => s.grupo === g).map(enlace)}</div>
        </div>
      ))}
    </nav>
  );
  const pie = (
    <div className="border-t border-white/15 pt-3 mt-4 text-[14px]">
      <p className="font-semibold text-papel">{usuario.nombre}</p>
      <p className="text-[#cfc3b3]">{ROL[usuario.rol]}</p>
      <p className="mt-2 flex items-center gap-2 text-[#cfc3b3]" role="status">
        <span className={`inline-block size-2.5 rounded-full ${vivo === "conectado" ? "bg-[#7fd18f]" : "bg-brasa-viva latido"}`} aria-hidden="true" />
        {vivo === "conectado" ? "En vivo" : "Reconectando…"}
      </p>
      <div className="flex flex-wrap gap-x-3 mt-2">
        <Link href="/cambiar-clave" className="underline underline-offset-2 text-[#e9dfd0] py-1 hover:text-white">Cambiar contraseña</Link>
        <button onClick={() => void bloquearPantalla()} className="underline underline-offset-2 text-[#e9dfd0] py-1 hover:text-white">Bloquear</button>
        <button onClick={salir} className="underline underline-offset-2 text-[#e9dfd0] py-1 hover:text-white">Salir</button>
      </div>
    </div>
  );
  const rapidos = secciones.filter((s) => ["/pos", "/caja", "/cocina", "/despacho", "/pedidos", "/panel"].includes(s.ruta)).slice(0, 4);
  return (
    <CtxUsuario.Provider value={usuario}>
      <ProveedorAvisos>
        <DialogoReautenticacion />
        <div className="min-h-dvh md:flex">
          <aside className="riel hidden md:flex md:flex-col md:w-56 lg:w-60 shrink-0 bg-carbon text-papel p-3 sticky top-0 h-dvh overflow-y-auto bg-[radial-gradient(120%_40%_at_50%_100%,rgb(217_90_40/.22),transparent_70%)]">
            <div className="px-2 py-2 mb-4"><Logo /></div>
            {nav}
            <div className="mt-auto">{pie}</div>
          </aside>
          <header className="riel md:hidden sticky top-0 z-30 bg-carbon text-papel flex items-center justify-between px-3 h-14">
            <Logo />
            <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="menu-movil" className="min-h-11 px-3 rounded-lg border border-white/30">Menú</button>
          </header>
          {menu && <div id="menu-movil" className="riel md:hidden fixed inset-x-0 top-14 bottom-0 z-30 bg-carbon text-papel p-3 overflow-y-auto">{nav}{pie}</div>}
          <main id="contenido" className="flex-1 min-w-0 px-4 py-5 md:px-7 md:py-7 pb-24 md:pb-8">{children}</main>
          {rapidos.length > 1 && (
            <nav aria-label="Accesos rápidos" className="vidrio md:hidden fixed bottom-0 inset-x-0 z-20 border-t border-linea grid pb-[env(safe-area-inset-bottom)]" style={{ gridTemplateColumns: `repeat(${rapidos.length}, 1fr)` }}>
              {rapidos.map((s) => <Link key={s.ruta} href={s.ruta} aria-current={ruta === s.ruta ? "page" : undefined} className={`text-center py-3 text-[14px] font-semibold ${ruta === s.ruta ? "text-tomate border-t-[3px] border-tomate -mt-px" : "text-carbon-2"}`}>{s.titulo}</Link>)}
            </nav>
          )}
        </div>
      </ProveedorAvisos>
    </CtxUsuario.Provider>
  );
}
