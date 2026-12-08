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
      <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#ecede7" /><path d="M14 44a18 18 0 0 1 36 0z" fill="#2e5b3b" /><path d="M22 44a10 10 0 0 1 20 0z" fill="#e0561c" /></svg>
      <span className="condensada text-xl font-bold leading-none">Al Horno</span>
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
      className={`block rounded-lg px-3 py-2 text-[15px] ${activa ? "bg-papel text-albahaca-2 font-semibold" : "text-albahaca-claro hover:bg-albahaca-2"}`}>{s.titulo}</Link>;
  };
  const nav = (
    <nav aria-label="Secciones" className="flex flex-col gap-4">
      {grupos.map((g) => (
        <div key={g}>
          <p className="px-3 pb-1 text-[13px] text-albahaca-claro/70">{g}</p>
          <div className="flex flex-col gap-0.5">{secciones.filter((s) => s.grupo === g).map(enlace)}</div>
        </div>
      ))}
    </nav>
  );
  const pie = (
    <div className="border-t border-white/15 pt-3 mt-4 text-[14px]">
      <p className="font-semibold text-papel">{usuario.nombre}</p>
      <p className="text-albahaca-claro/80">{ROL[usuario.rol]}</p>
      <p className="mt-2 flex items-center gap-2 text-albahaca-claro/80">
        <span className={`inline-block size-2 rounded-full ${vivo === "conectado" ? "bg-[#8fd19e]" : "bg-brasa latido"}`} aria-hidden="true" />
        {vivo === "conectado" ? "En vivo" : "Reconectando…"}
      </p>
      <div className="flex flex-wrap gap-x-3 mt-2">
        <Link href="/cambiar-clave" className="underline text-albahaca-claro py-1">Cambiar contraseña</Link>
        <button onClick={() => void bloquearPantalla()} className="underline text-albahaca-claro py-1">Bloquear</button>
        <button onClick={salir} className="underline text-albahaca-claro py-1">Salir</button>
      </div>
    </div>
  );
  const rapidos = secciones.filter((s) => ["/pos", "/caja", "/cocina", "/despacho", "/pedidos", "/panel"].includes(s.ruta)).slice(0, 4);
  return (
    <CtxUsuario.Provider value={usuario}>
      <ProveedorAvisos>
        <DialogoReautenticacion />
        <div className="min-h-dvh md:flex">
          <aside className="hidden md:flex md:flex-col md:w-56 lg:w-60 shrink-0 bg-albahaca text-papel p-3 sticky top-0 h-dvh overflow-y-auto">
            <div className="px-2 py-2 mb-4"><Logo /></div>
            {nav}
            <div className="mt-auto">{pie}</div>
          </aside>
          <header className="md:hidden sticky top-0 z-30 bg-albahaca text-papel flex items-center justify-between px-3 h-14">
            <Logo />
            <button onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-controls="menu-movil" className="min-h-11 px-3 rounded-lg border border-white/30">Menú</button>
          </header>
          {menu && <div id="menu-movil" className="md:hidden fixed inset-x-0 top-14 bottom-0 z-30 bg-albahaca text-papel p-3 overflow-y-auto">{nav}{pie}</div>}
          <main id="contenido" className="flex-1 min-w-0 px-4 py-5 md:px-7 md:py-7 pb-24 md:pb-8">{children}</main>
          {rapidos.length > 1 && (
            <nav aria-label="Accesos rápidos" className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-papel border-t border-linea grid" style={{ gridTemplateColumns: `repeat(${rapidos.length}, 1fr)` }}>
              {rapidos.map((s) => <Link key={s.ruta} href={s.ruta} aria-current={ruta === s.ruta ? "page" : undefined} className={`text-center py-3 text-[14px] font-semibold ${ruta === s.ruta ? "text-albahaca border-t-2 border-albahaca -mt-px" : "text-carbon-2"}`}>{s.titulo}</Link>)}
            </nav>
          )}
        </div>
      </ProveedorAvisos>
    </CtxUsuario.Provider>
  );
}
