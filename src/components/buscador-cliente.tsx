"use client";
// Buscador de clientes (Vender y factura): escribe nombre, teléfono, cédula/RUC o correo y elige de la lista.
// Si no hay coincidencias, el texto escrito se usa tal cual (por ejemplo, el nombre de quien retira).
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/cliente";

export type ClienteBuscado = { id: string; nombre: string; telefono: string | null; email: string | null; tipo_identificacion: string | null; identificacion: string | null; direccion: string };

const ID: Record<string, string> = { cedula: "Cédula", ruc: "RUC", pasaporte: "Pasaporte" };

export function BuscadorCliente({ etiqueta, texto, alCambiarTexto, alElegir, elegido, alQuitar, placeholder = "Nombre, teléfono o cédula/RUC" }: {
  etiqueta: string; texto: string; alCambiarTexto: (t: string) => void; alElegir: (c: ClienteBuscado) => void;
  elegido?: ClienteBuscado | null; alQuitar?: () => void; placeholder?: string;
}) {
  const id = useId(), lista = `${id}-lista`;
  const [resultados, setResultados] = useState<ClienteBuscado[]>([]);
  const [abierto, setAbierto] = useState(false), [activo, setActivo] = useState(-1), [buscando, setBuscando] = useState(false);
  const ultimo = useRef("");

  useEffect(() => {
    const t = texto.trim();
    if (elegido || t.length < 2) { setResultados([]); return; }
    ultimo.current = t;
    setBuscando(true);
    const h = setTimeout(async () => {
      try {
        const r = await api<{ clientes: ClienteBuscado[] }>(`/api/clientes/buscar?q=${encodeURIComponent(t)}`);
        if (ultimo.current === t) { setResultados(r.clientes); setActivo(-1); }
      } catch { if (ultimo.current === t) setResultados([]); } finally { if (ultimo.current === t) setBuscando(false); }
    }, 250);
    return () => clearTimeout(h);
  }, [texto, elegido]);

  const elegir = (c: ClienteBuscado) => { alElegir(c); setAbierto(false); setResultados([]); };

  if (elegido) return (
    <div>
      <span className="block text-[14px] font-semibold mb-1.5">{etiqueta}</span>
      <div className="entrada flex items-center justify-between gap-2 !h-auto py-2">
        <span className="min-w-0"><span className="font-semibold">{elegido.nombre}</span>
          <span className="block text-[13px] text-carbon-2 truncate">{[elegido.telefono, elegido.identificacion && `${ID[elegido.tipo_identificacion ?? ""] ?? "Id."} ${elegido.identificacion}`].filter(Boolean).join(" · ") || "Cliente registrado"}</span></span>
        {alQuitar && <button type="button" className="underline text-[14px] shrink-0" onClick={alQuitar}>Cambiar</button>}
      </div>
    </div>
  );

  const mostrar = abierto && texto.trim().length >= 2;
  return (
    <div className="relative">
      <label htmlFor={id} className="block text-[14px] font-semibold mb-1.5">{etiqueta}</label>
      <input id={id} className="entrada" value={texto} placeholder={placeholder} autoComplete="off" role="combobox" aria-expanded={mostrar} aria-controls={lista}
        aria-autocomplete="list" aria-activedescendant={activo >= 0 ? `${lista}-${activo}` : undefined}
        onChange={(e) => { alCambiarTexto(e.target.value); setAbierto(true); }} onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 150)}
        onKeyDown={(e) => {
          if (!resultados.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActivo((a) => Math.min(a + 1, resultados.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActivo((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && activo >= 0) { e.preventDefault(); elegir(resultados[activo]); }
          else if (e.key === "Escape") setAbierto(false);
        }} />
      {mostrar && (
        <ul id={lista} role="listbox" aria-label="Clientes encontrados" className="absolute z-30 left-0 right-0 mt-1 bg-papel border border-linea rounded-xl shadow-lg max-h-72 overflow-auto">
          {resultados.map((c, i) => (
            <li key={c.id} id={`${lista}-${i}`} role="option" aria-selected={i === activo}
              className={`px-3 py-2 cursor-pointer ${i === activo ? "bg-harina-2" : "hover:bg-harina"}`}
              onMouseDown={(e) => { e.preventDefault(); elegir(c); }}>
              <span className="font-semibold">{c.nombre}</span>
              <span className="block text-[13px] text-carbon-2">{[c.telefono, c.identificacion && `${ID[c.tipo_identificacion ?? ""] ?? "Id."} ${c.identificacion}`, c.email].filter(Boolean).join(" · ") || "Sin datos de contacto"}</span>
            </li>
          ))}
          {!resultados.length && <li className="px-3 py-2 text-[14px] text-carbon-2">{buscando ? "Buscando…" : "Sin coincidencias: se usará el texto escrito."}</li>}
        </ul>
      )}
    </div>
  );
}
