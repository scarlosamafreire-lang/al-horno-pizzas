"use client";
// Al Horno Tracker (público y privado por enlace). AHP-003 §7: recorrido ilustrado ORIGINAL que cambia según la
// modalidad, y que refleja EXCLUSIVAMENTE los estados que confirma el servidor. No hay barra que avance con el reloj:
// la ilustración solo cambia cuando cambia el estado real (antes, la brasa crecía con el tiempo estimado: corregido).
import { useEffect, useState } from "react";

type Paso = { clave: string; titulo: string; detalle: string; estado: "hecho" | "actual" | "pendiente"; en: string | null };
type Datos = { numero: number; canal: string; modalidad: string; estado: string; cancelado: boolean; pasos: Paso[]; negocio: string;
  tiempo: { desde: string; eta_min: number | null; eta_max: number; estimado_listo: string } | null; hora_pactada: string | null; items: { cantidad: number; descripcion: string }[]; actualizado: string };

const cuentaProductos = (n: number) => `${n} ${n === 1 ? "producto" : "productos"}`;
const hora = (d: string) => new Date(d).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", timeZone: "America/Guayaquil", hourCycle: "h23" });
const MOD: Record<string, string> = { para_llevar: "Para llevar", servir: "Para servir en el local", retirar: "Para retirar", domicilio: "A domicilio" };

export function Seguimiento({ token, inicial }: { token: string; inicial: Datos | null }) {
  const [d, setD] = useState<Datos | null>(inicial);
  const [sinConexion, setSinConexion] = useState(false);
  useEffect(() => {
    if (!inicial) return;
    const cargar = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/t/${encodeURIComponent(token)}`, { cache: "no-store" });
        if (r.status === 404) { setD(null); return; }
        if (r.ok) { setD(await r.json()); setSinConexion(false); }
      } catch { setSinConexion(true); }
    };
    const t = setInterval(cargar, 15000);
    document.addEventListener("visibilitychange", cargar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", cargar); };
  }, [token, inicial]);

  if (!d) return (
    <main className="min-h-dvh grid place-items-center p-6 text-center bg-harina">
      <div className="max-w-sm">
        <svg aria-hidden="true" width="120" height="70" viewBox="0 0 120 70" className="mx-auto mb-4"><path d="M6 68a54 54 0 0 1 108 0z" fill="#211d19" /><path d="M24 68a36 36 0 0 1 72 0z" fill="#4a423b" /></svg>
        <h1 className="condensada text-[2.4rem] uppercase">Este enlace ya no está activo</h1>
        <p className="text-oregano mt-2">Puede haber vencido o haber sido reemplazado. Si tu pedido sigue en curso, pide el enlace actualizado por WhatsApp.</p>
      </div>
    </main>
  );
  const actual = d.pasos.find((p) => p.estado === "actual");
  const terminado = d.estado === "finalizado";
  const enCocina = ["en_preparacion", "en_horno"].includes(d.estado) && d.tiempo;
  const titular = d.cancelado ? "Pedido cancelado" : terminado ? d.pasos[d.pasos.length - 1].titulo : actual?.titulo ?? "Recibido";

  return (
    <main className="min-h-dvh bg-harina">
      <div className="bg-carbon text-papel pb-16 bg-[radial-gradient(90%_70%_at_50%_120%,rgb(217_90_40/.35),transparent_70%)]">
        <div className="mx-auto max-w-md px-5 pt-7">
          <p className="text-[14px] text-[#cfc3b3] flex items-center justify-between"><span>{d.negocio}</span><span className="rounded-full border border-white/25 px-2.5 py-0.5 text-[13px]">{MOD[d.modalidad]}</span></p>
          <h1 className="cifra text-[64px] mt-3">#{d.numero}</h1>
          <p className={`condensada text-[2.1rem] uppercase mt-2 ${d.cancelado ? "text-[#ff9b8f]" : ""}`} aria-live="polite">{titular}</p>
          {actual?.detalle && !d.cancelado && <p className="text-[#e9dfd0] mt-1">{actual.detalle}</p>}
        </div>
      </div>

      <div className="mx-auto max-w-md px-5 -mt-12">
        <div className="rounded-[22px] bg-papel border border-linea shadow-[0_24px_40px_-28px_rgb(33_29_25/.8)] px-3 pt-4 pb-2">
          <Recorrido pasos={d.pasos} modalidad={d.modalidad} cancelado={d.cancelado} />
        </div>

        {enCocina && <p className="mt-5 text-[15px]">Estimado: listo cerca de las <strong className="num">{hora(d.tiempo!.estimado_listo)}</strong>. Es una estimación de cocina, no un compromiso de entrega.</p>}
        {d.hora_pactada && !terminado && <p className="mt-2 text-[15px]">Hora acordada: <strong className="num">{hora(d.hora_pactada)}</strong></p>}

        <ol className="mt-7 relative" aria-label="Progreso del pedido">
          {d.pasos.map((p, i) => (
            <li key={p.clave} className="relative pl-11 pb-6 last:pb-0" aria-current={p.estado === "actual" ? "step" : undefined}>
              {i < d.pasos.length - 1 && <span aria-hidden="true" className={`absolute left-[14px] top-8 bottom-0 w-[3px] rounded ${p.estado === "hecho" ? "bg-albahaca" : "bg-linea"}`} />}
              <span aria-hidden="true" className={`absolute left-0 top-0 size-[31px] grid place-items-center border-[3px] rounded-[999px_999px_8px_8px] ${p.estado === "hecho" ? "bg-albahaca border-albahaca text-white" : p.estado === "actual" ? "bg-brasa-viva border-brasa-viva text-carbon" : "bg-papel border-linea"}`}>{p.estado === "hecho" ? "✓" : p.estado === "actual" ? "•" : ""}</span>
              <p className={`font-semibold ${p.estado === "pendiente" ? "text-oregano" : ""}`}>{p.titulo}<span className="sr-only">{p.estado === "hecho" ? " (completado)" : p.estado === "actual" ? " (en curso)" : " (pendiente)"}</span></p>
              {p.en && <p className="text-[14px] text-oregano num">{hora(p.en)}</p>}
            </li>
          ))}
        </ol>

        <details className="mt-8 rounded-[16px] bg-papel border border-linea p-4">
          <summary className="font-semibold cursor-pointer min-h-8">Tu pedido ({cuentaProductos(d.items.reduce((s, i) => s + i.cantidad, 0))})</summary>
          <ul className="mt-2 text-[15px]">{d.items.map((i, k) => <li key={k}><span className="num font-semibold">{i.cantidad}×</span> {i.descripcion}</li>)}</ul>
        </details>
        <p className="text-[13px] text-oregano mt-6 pb-10">{sinConexion ? "Sin conexión: se actualizará al volver la señal." : `Se actualiza solo. Última consulta ${hora(d.actualizado)}.`} Este enlace es personal: no lo compartas.</p>
      </div>
    </main>
  );
}

// ── Recorrido ilustrado: una estación por paso REAL del servidor; la escena final cambia con la modalidad. ──
function Estacion({ clave, modalidad }: { clave: string; modalidad: string }) {
  const c = "currentColor";
  switch (clave) {
    case "recibido": return <g><rect x="-11" y="-14" width="22" height="26" rx="2" fill="none" stroke={c} strokeWidth="2.2" /><path d="M-6 -6h12M-6 0h12M-6 6h7" stroke={c} strokeWidth="2" strokeLinecap="round" /></g>;
    case "pago": return <g><rect x="-14" y="-9" width="28" height="18" rx="3" fill="none" stroke={c} strokeWidth="2.2" /><path d="M-14 -3h28M-8 4h6" stroke={c} strokeWidth="2.2" strokeLinecap="round" /></g>;
    case "preparando": return <g><circle r="12" fill="none" stroke={c} strokeWidth="2.2" /><circle r="7" fill="none" stroke={c} strokeWidth="1.6" strokeDasharray="2 3" /><path d="M14 -12l-8 8" stroke={c} strokeWidth="2.4" strokeLinecap="round" /></g>;
    case "horno": return <g><path d="M-15 12v-8a15 15 0 0 1 30 0v8z" fill="none" stroke={c} strokeWidth="2.2" /><path d="M-4 12c0-5 2-6 4-10 2 4 4 5 4 10z" fill={c} /></g>;
    case "listo": return <g><rect x="-14" y="-6" width="28" height="16" rx="2" fill="none" stroke={c} strokeWidth="2.2" /><path d="M-14 -6l4-6h20l4 6" fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round" /><path d="M-5 3h10" stroke={c} strokeWidth="2.2" strokeLinecap="round" /></g>;
    case "en_camino": return <g><circle cx="-9" cy="8" r="5" fill="none" stroke={c} strokeWidth="2.2" /><circle cx="10" cy="8" r="5" fill="none" stroke={c} strokeWidth="2.2" /><path d="M-4 8h9l-3-10h-6M5 -2l5 10M2 -9h5l2 7" fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></g>;
    default: // final: distinto por modalidad
      if (modalidad === "domicilio") return <g><path d="M-14 13v-13l14-11 14 11v13z" fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round" /><rect x="-4" y="3" width="8" height="10" fill={c} /></g>;
      if (modalidad === "servir") return <g><path d="M-16 -2h32M-11 -2v14M11 -2v14" stroke={c} strokeWidth="2.4" strokeLinecap="round" /><path d="M-8 -2a8 5 0 0 1 16 0" fill={c} /></g>;
      if (modalidad === "retirar") return <g><path d="M-10 6v-9a2 2 0 0 1 4 0v6M-6 2v-10a2 2 0 0 1 4 0v9M-2 1v-7a2 2 0 0 1 4 0v8c0 6-3 10-8 10-4 0-6-2-8-6l-2-3a2 2 0 0 1 3-2l3 3" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></g>;
      return <g><path d="M-11 -5h22l-2 18h-18z" fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round" /><path d="M-5 -5v-3a5 5 0 0 1 10 0v3" fill="none" stroke={c} strokeWidth="2.2" /></g>;
  }
}

function Recorrido({ pasos, modalidad, cancelado }: { pasos: Paso[]; modalidad: string; cancelado: boolean }) {
  const n = pasos.length, ancho = 340, paso = (ancho - 60) / Math.max(1, n - 1);
  const xs = pasos.map((_, i) => 30 + i * paso);
  const idxActual = pasos.findIndex((p) => p.estado === "actual");
  const hechos = pasos.filter((p) => p.estado === "hecho").length;
  const hasta = cancelado ? -1 : idxActual >= 0 ? idxActual : hechos - 1;
  // con 6+ estaciones las etiquetas no caben en una fila a 360 px: se alternan en dos alturas
  const escalonar = n >= 6;
  return (
    <figure>
      <svg viewBox={`0 0 ${ancho} ${escalonar ? 126 : 112}`} className="w-full h-auto" role="img" aria-label={`Recorrido del pedido: ${pasos.map((p) => `${p.titulo} ${p.estado === "hecho" ? "completado" : p.estado === "actual" ? "en curso" : "pendiente"}`).join(", ")}`}>
        {/* camino: tramo recorrido en albahaca, pendiente punteado */}
        <path d={`M${xs[0]} 46H${xs[n - 1]}`} stroke="#d9ccb7" strokeWidth="4" strokeDasharray="2 8" strokeLinecap="round" />
        {hasta > 0 && <path d={`M${xs[0]} 46H${xs[hasta]}`} stroke="#315a43" strokeWidth="4" strokeLinecap="round" />}
        {pasos.map((p, i) => {
          const on = p.estado !== "pendiente" && !cancelado;
          const cur = p.estado === "actual" && !cancelado;
          return (
            <g key={p.clave} transform={`translate(${xs[i]} 46)`}>
              {cur && <path d="M-26 22v-20a26 26 0 0 1 52 0v20z" fill="#d95a28" opacity=".18" />}
              <path d="M-21 18v-16a21 21 0 0 1 42 0v16z" fill={cur ? "#d95a28" : on ? "#315a43" : "#fffcf7"} stroke={cur ? "#d95a28" : on ? "#315a43" : "#d9ccb7"} strokeWidth="2" />
              <g transform="translate(0 2) scale(.85)" color={cur ? "#211d19" : on ? "#fffcf7" : "#9b8f80"}><Estacion clave={p.clave} modalidad={modalidad} /></g>
              <text y={escalonar && i % 2 ? 58 : 44} textAnchor="middle" fontSize="10.5" fontWeight={cur ? 700 : 500} fill={on || cur ? "#211d19" : "#6b6259"} fontFamily="var(--font-sans)">{etiquetaCorta(p.clave, modalidad)}</text>
            </g>
          );
        })}
      </svg>
      {cancelado && <figcaption className="text-center text-[14px] text-tomate-2 font-semibold pb-1">El pedido fue cancelado. Si pagaste, caja gestiona la devolución.</figcaption>}
    </figure>
  );
}

function etiquetaCorta(clave: string, modalidad: string) {
  const fin: Record<string, string> = { para_llevar: "Entregado", servir: "Servido", retirar: "Retirado", domicilio: "Entregado" };
  return ({ recibido: "Recibido", pago: "Pago", preparando: "Preparación", horno: "Horno", listo: "Listo", en_camino: "En camino" } as Record<string, string>)[clave] ?? fin[modalidad] ?? "Final";
}
