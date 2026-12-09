"use client";
// Carga de datos del negocio (AHP-004 §8). Tres pasos visibles: elegir qué cargar y bajar la plantilla, subir el archivo
// y revisar la vista previa fila por fila, confirmar. Nada se guarda antes de «Confirmar carga»; la confirmación usa la
// huella del mismo archivo que se revisó. A la derecha, lo que aún falta configurar y el historial de cargas.
import { useRef, useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { fecha } from "@/lib/etiquetas";
import { Boton, Cargando, Encabezado, ErrorCarga, Insignia, Nota, Panel, Vacio, useAvisos } from "@/components/ui";

type Col = { clave: string; titulo: string; ayuda: string; requerida?: boolean; lista?: string[] };
type Tipo = { tipo: string; titulo: string; descripcion: string; columnas: Col[] };
type Verif = { tema: string; estado: "listo" | "revisar" | "pendiente"; detalle: string; enlace: string | null; destino: string | null };
type Hist = { tipo: string; origen: string; filas: number; en: string; usuario: string; resultado: Record<string, unknown> };
type FilaPrevia = { fila: number; accion: "crear" | "actualizar" | "sin_cambios" | "error"; clave: string; resumen: string; problemas: string[] };
type Previa = { sha256: string; origen: string; filas: FilaPrevia[]; generales: string[]; resumen: Record<"total" | "crear" | "actualizar" | "sin_cambios" | "errores", number>; puede_confirmar: boolean };
type Carga = { contenido?: string; xlsx_base64?: string; nombre: string };

const RESULTADO: Record<string, string> = { creados: "insumos nuevos", actualizados: "insumos actualizados", lotes: "lotes de inventario", productos_creados: "productos nuevos", productos_actualizados: "productos actualizados",
  categorias_creadas: "categorías nuevas", borradores: "recetas en borrador para aprobar", proveedores_creados: "proveedores nuevos", contratos: "comisiones actualizadas", usuarios_creados: "usuarios nuevos" };
const ACCION = { crear: { tono: "albahaca", texto: "Se crea" }, actualizar: { tono: "cielo", texto: "Se actualiza" }, sin_cambios: { tono: "neutro", texto: "Sin cambios" }, error: { tono: "pomodoro", texto: "Con error" } } as const;
const VERIF = { listo: { tono: "albahaca", texto: "Listo" }, revisar: { tono: "ambar", texto: "Revisar" }, pendiente: { tono: "pomodoro", texto: "Pendiente" } } as const;

async function leerArchivo(f: File): Promise<Carga> {
  if (/\.xlsx$/i.test(f.name)) {
    const b = new Uint8Array(await f.arrayBuffer());
    let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return { xlsx_base64: btoa(s), nombre: f.name };
  }
  if (/\.(csv|txt)$/i.test(f.name)) return { contenido: await f.text(), nombre: f.name };
  throw new Error("Sube la plantilla en Excel (.xlsx) o CSV.");
}

export function Datos() {
  const d = useDatos<{ tipos: Tipo[]; permitidos: string[]; verificacion: Verif[]; historial: Hist[]; demostracion: boolean }>("/api/datos");
  const [tipo, setTipo] = useState("insumos");
  const [carga, setCarga] = useState<Carga | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [resultado, setResultado] = useState<{ temporales: { email: string; clave_temporal: string }[] | null; texto: string } | null>(null);
  const [soloErrores, setSoloErrores] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const avisar = useAvisos();
  if (d.error && !d.datos) return <ErrorCarga error={d.error} reintentar={d.recargar} />;
  if (!d.datos) return <Cargando />;
  const def = d.datos.tipos.find((t) => t.tipo === tipo)!;
  const permitido = d.datos.permitidos.includes(tipo);
  const limpiar = () => { setCarga(null); setPrevia(null); setSoloErrores(false); if (archivo.current) archivo.current.value = ""; };
  const elegir = (t: string) => { setTipo(t); limpiar(); setResultado(null); };

  async function revisar(f: File | undefined) {
    if (!f) return;
    setResultado(null); setPrevia(null);
    try {
      const c = await leerArchivo(f);
      setCarga(c);
      setPrevia(await api<Previa>("/api/datos", { accion: "previa", tipo, contenido: c.contenido, xlsx_base64: c.xlsx_base64 }));
    } catch (e) { avisar((e as Error).message, "error"); limpiar(); }
  }
  async function confirmarCarga() {
    if (!carga || !previa) return;
    const r = await api<Record<string, unknown> & { temporales: { email: string; clave_temporal: string }[] | null }>("/api/datos", { accion: "confirmar", tipo, sha256: previa.sha256, contenido: carga.contenido, xlsx_base64: carga.xlsx_base64 });
    const texto = Object.entries(r).filter(([k, v]) => k !== "temporales" && typeof v === "number").map(([k, v]) => `${v} ${RESULTADO[k] ?? k.replace(/_/g, " ")}`).join(", ") + ".";
    setResultado({ temporales: r.temporales, texto });
    limpiar(); d.recargar();
  }
  const filas = previa ? (soloErrores ? previa.filas.filter((f) => f.accion === "error") : previa.filas) : [];

  return (
    <div>
      <Encabezado titulo="Carga de datos" descripcion={d.datos.demostracion
        ? "Ambiente de demostración: solo se aceptan archivos con origen «demo». El menú, los costos y el personal reales se cargan en el ambiente del negocio."
        : "Carga el menú, los insumos, las recetas y el personal reales del negocio desde plantillas. Nada se guarda hasta que confirmas la vista previa."} />
      <div className="grid xl:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <Panel titulo="Qué vas a cargar">
            <div role="radiogroup" aria-label="Tipo de datos" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {d.datos.tipos.map((t) => {
                const ok = d.datos!.permitidos.includes(t.tipo);
                return <button key={t.tipo} role="radio" aria-checked={t.tipo === tipo} onClick={() => elegir(t.tipo)}
                  className={`text-left rounded-[10px] border px-3 py-2 min-h-11 ${t.tipo === tipo ? "border-carbon bg-carbon text-papel" : "border-linea bg-papel hover:border-carbon"} ${ok ? "" : "opacity-60"}`}>
                  <span className="font-semibold block">{t.titulo}</span>{!ok && <span className="text-[12px]">Sin permiso</span>}</button>;
              })}
            </div>
            <p className="text-[14px] text-carbon-2 mt-3">{def.descripcion}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              <a className="min-h-11 px-4 inline-flex items-center rounded-[10px] border border-linea bg-papel font-semibold hover:bg-harina-2" href={`/api/datos?plantilla=${tipo}&formato=xlsx`} download>Bajar plantilla Excel</a>
              <a className="min-h-11 px-4 inline-flex items-center rounded-[10px] border border-linea bg-papel font-semibold hover:bg-harina-2" href={`/api/datos?plantilla=${tipo}&formato=csv`} download>Bajar plantilla CSV</a>
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer font-semibold text-[15px]">Columnas de la plantilla</summary>
              <div className="overflow-x-auto mt-2" tabIndex={0} role="region" aria-label="Columnas de la plantilla"><table className="tabla">
                <thead><tr><th>Columna</th><th>Qué poner</th><th>Obligatoria</th></tr></thead>
                <tbody>{def.columnas.map((c) => <tr key={c.clave}><td><code>{c.clave}</code></td><td>{c.ayuda}</td><td>{c.requerida ? "Sí" : "No"}</td></tr>)}</tbody>
              </table></div>
            </details>
          </Panel>

          <Panel titulo="Archivo y vista previa">
            {!permitido ? <Nota tono="pomodoro">Tu rol no puede cargar {def.titulo.toLowerCase()}. Pide a la propietaria que lo haga o que te dé el permiso.</Nota> : <>
              <label className="flex flex-col gap-1 max-w-md">
                <span className="font-semibold text-[15px]">Archivo completado (.xlsx o .csv)</span>
                <input ref={archivo} type="file" accept=".xlsx,.csv,text/csv" className="entrada py-2" onChange={(e) => revisar(e.target.files?.[0])} />
              </label>
              {resultado && <div className="mt-3 flex flex-col gap-2">
                <Nota tono="albahaca">Carga guardada. {resultado.texto}</Nota>
                {resultado.temporales?.length ? <Nota tono="ambar"><span className="block font-semibold mb-1">Contraseñas temporales (se muestran solo esta vez)</span>
                  <ul className="num text-[14px]">{resultado.temporales.map((t) => <li key={t.email}>{t.email}: <code>{t.clave_temporal}</code></li>)}</ul>
                  <span className="block mt-1">Entrégalas en persona. Cada usuario debe cambiarla al ingresar.</span></Nota> : null}
              </div>}
            </>}
            {previa && <div className="mt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2" aria-live="polite">
                <span className="font-semibold">{carga?.nombre}: {previa.resumen.total} fila{previa.resumen.total === 1 ? "" : "s"}</span>
                {previa.resumen.crear > 0 && <Insignia tono="albahaca">{previa.resumen.crear} se crean</Insignia>}
                {previa.resumen.actualizar > 0 && <Insignia tono="cielo">{previa.resumen.actualizar} se actualizan</Insignia>}
                {previa.resumen.sin_cambios > 0 && <Insignia>{previa.resumen.sin_cambios} sin cambios</Insignia>}
                {previa.resumen.errores > 0 && <Insignia tono="pomodoro">{previa.resumen.errores} con error</Insignia>}
              </div>
              {previa.generales.map((g) => <Nota key={g} tono="pomodoro">{g}</Nota>)}
              {previa.resumen.errores > 0 && <label className="inline-flex items-center gap-2 text-[15px]"><input type="checkbox" checked={soloErrores} onChange={(e) => setSoloErrores(e.target.checked)} /> Ver solo filas con error</label>}
              <div className="overflow-x-auto max-h-[480px]" tabIndex={0} role="region" aria-label="Vista previa de la carga"><table className="tabla">
                <thead><tr><th className="der">Fila</th><th>Resultado</th><th>Detalle</th></tr></thead>
                <tbody>{filas.map((f) => <tr key={f.fila}>
                  <td className="der num">{f.fila}</td>
                  <td><Insignia tono={ACCION[f.accion].tono}>{ACCION[f.accion].texto}</Insignia></td>
                  <td>{f.resumen}{f.problemas.length > 0 && <ul className="text-tomate-2 text-[14px] list-disc pl-5">{f.problemas.map((p) => <li key={p}>{p}</li>)}</ul>}</td>
                </tr>)}</tbody>
              </table></div>
              <div className="flex flex-wrap gap-2">
                <Boton variante="primario" disabled={!previa.puede_confirmar} onClick={confirmarCarga} exito="Carga guardada.">Confirmar carga</Boton>
                <Boton variante="fantasma" onClick={limpiar}>Descartar</Boton>
              </div>
              {!previa.puede_confirmar && !previa.generales.length && previa.resumen.errores === 0 && <p className="text-[14px] text-carbon-2">No hay nada nuevo que guardar en este archivo.</p>}
              {previa.resumen.errores > 0 && <p className="text-[14px] text-carbon-2">Corrige las filas con error en tu archivo y vuelve a subirlo. Se carga todo o nada.</p>}
            </div>}
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel titulo="Antes de operar">
            <ul className="flex flex-col gap-3">{d.datos.verificacion.map((v) => <li key={v.tema}>
              <div className="flex items-center justify-between gap-2"><span className="font-semibold text-[15px]">{v.tema}</span><Insignia tono={VERIF[v.estado].tono}>{VERIF[v.estado].texto}</Insignia></div>
              <p className="text-[13px] text-carbon-2">{v.detalle}{v.enlace && <> <a className="underline" href={v.enlace}>Abrir {v.destino}</a></>}</p>
            </li>)}</ul>
          </Panel>
          <Panel titulo="Cargas anteriores">
            {d.datos.historial.length ? <ul className="flex flex-col gap-2">{d.datos.historial.map((h, i) => <li key={i} className="text-[14px]">
              <span className="font-semibold">{d.datos!.tipos.find((t) => t.tipo === h.tipo)?.titulo ?? h.tipo}</span> · {h.filas} filas <Insignia tono={h.origen === "demo" ? "ambar" : "albahaca"}>{h.origen === "demo" ? "Demostración" : "Propietaria"}</Insignia>
              <span className="block text-carbon-2 text-[13px]">{fecha(h.en)} · {h.usuario}</span></li>)}</ul>
              : <Vacio titulo="Aún no hay cargas" texto="Baja una plantilla, complétala y súbela aquí." />}
          </Panel>
        </div>
      </div>
    </div>
  );
}
