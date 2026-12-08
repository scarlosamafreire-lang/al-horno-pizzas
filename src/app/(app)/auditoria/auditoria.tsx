"use client";
import { useState } from "react";
import { useDatos } from "@/lib/cliente";
import { fechaHora } from "@/lib/etiquetas";
import { Cargando, Encabezado, ErrorCarga, Panel, Vacio } from "@/components/ui";

const GRUPOS: [string, string][] = [["", "Todo"], ["sesion", "Sesiones"], ["caja", "Caja"], ["pedido", "Pedidos"], ["fiscal", "Facturación"], ["receta", "Recetas"], ["inventario", "Inventario"], ["impresion", "Impresión"], ["usuario", "Usuarios"], ["integracion", "Integraciones"], ["configuracion", "Configuración"]];

export function Auditoria() {
  const [g, setG] = useState("");
  const { datos, error, recargar } = useDatos<{ registros: { id: string; en: string; actor: string; accion: string; entidad: string; entidad_id: string | null; datos: unknown; ip: string | null }[] }>(`/api/auditoria${g ? `?accion=${g}` : ""}`);
  return (
    <div>
      <Encabezado titulo="Auditoría" descripcion="Registro de solo inserción: nadie puede editar ni borrar estas filas, tampoco la propietaria." />
      <div className="flex flex-wrap gap-1.5 mb-4">{GRUPOS.map(([k, t]) => <button key={k} aria-pressed={g === k} onClick={() => setG(k)} className={`rounded-full px-3 min-h-9 text-[14px] border ${g === k ? "bg-albahaca text-white border-albahaca" : "border-linea bg-papel"}`}>{t}</button>)}</div>
      {error && !datos ? <ErrorCarga error={error} reintentar={recargar} /> : !datos ? <Cargando /> : !datos.registros.length ? <Vacio titulo="Sin registros" /> : (
        <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
          <thead><tr><th>Fecha</th><th>Quién</th><th>Acción</th><th>Sobre</th><th>Detalle</th></tr></thead>
          <tbody>{datos.registros.map((r) => <tr key={r.id}><td className="num whitespace-nowrap">{fechaHora(r.en)}</td><td>{r.actor.replace(/^\w+:/, "")}</td><td className="num text-[13px]">{r.accion}</td>
            <td className="text-[13px]">{r.entidad}{r.entidad_id ? ` ${r.entidad_id.slice(0, 8)}` : ""}</td><td className="text-[12px] text-carbon-2 max-w-md break-words font-mono">{JSON.stringify(r.datos).slice(0, 220)}</td></tr>)}</tbody></table></div></Panel>
      )}
    </div>
  );
}
