"use client";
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
  // el primer render usa la hora del servidor para que la hidratación coincida; luego avanza con el reloj local
  const [ahora, setAhora] = useState(() => (inicial ? new Date(inicial.actualizado).getTime() : 0));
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
    setAhora(Date.now());
    const reloj = setInterval(() => setAhora(Date.now()), 30000);
    document.addEventListener("visibilitychange", cargar);
    return () => { clearInterval(t); clearInterval(reloj); document.removeEventListener("visibilitychange", cargar); };
  }, [token, inicial]);

  if (!d) return (
    <main className="min-h-dvh grid place-items-center p-6 text-center bg-harina">
      <div className="max-w-sm"><h1 className="condensada text-3xl font-bold">Este enlace ya no está activo</h1>
        <p className="text-oregano mt-2">Puede haber vencido o haber sido reemplazado. Si tu pedido sigue en curso, pide el enlace actualizado por WhatsApp.</p></div>
    </main>
  );
  const actual = d.pasos.find((p) => p.estado === "actual");
  const terminado = d.estado === "finalizado";
  const enCocina = ["en_preparacion", "en_horno"].includes(d.estado) && d.tiempo;
  const transcurrido = enCocina ? (ahora - new Date(d.tiempo!.desde).getTime()) / 60000 : 0;
  const avance = enCocina ? Math.min(1, transcurrido / d.tiempo!.eta_max) : terminado || ["listo", "en_camino"].includes(d.estado) ? 1 : 0;
  const titular = d.cancelado ? "Pedido cancelado" : terminado ? d.pasos[d.pasos.length - 1].titulo : actual?.titulo ?? "Recibido";

  return (
    <main className="min-h-dvh bg-harina">
      <div className="mx-auto max-w-md px-5 pt-8 pb-12">
        <p className="text-[14px] text-oregano">{d.negocio} · {MOD[d.modalidad]}</p>
        <div className="flex items-end justify-between mt-1">
          <h1 className="condensada text-[56px] leading-none font-bold num">#{d.numero}</h1>
          <Horno avance={avance} frio={d.cancelado} />
        </div>
        <p className={`condensada text-3xl font-bold mt-4 leading-tight ${d.cancelado ? "text-pomodoro" : ""}`} aria-live="polite">{titular}</p>
        {actual?.detalle && !d.cancelado && <p className="text-carbon-2 mt-1">{actual.detalle}</p>}
        {enCocina && <p className="mt-3 text-[15px]">Estimado: listo cerca de las <strong className="num">{hora(d.tiempo!.estimado_listo)}</strong>. Es una estimación de cocina, no un compromiso de entrega.</p>}
        {d.hora_pactada && !terminado && <p className="mt-2 text-[15px]">Hora acordada: <strong className="num">{hora(d.hora_pactada)}</strong></p>}

        <ol className="mt-8 relative" aria-label="Progreso del pedido">
          {d.pasos.map((p, i) => (
            <li key={p.clave} className="relative pl-10 pb-6 last:pb-0" aria-current={p.estado === "actual" ? "step" : undefined}>
              {i < d.pasos.length - 1 && <span aria-hidden="true" className={`absolute left-[13px] top-7 bottom-0 w-[3px] rounded ${p.estado === "hecho" ? "bg-albahaca" : "bg-linea"}`} />}
              <span aria-hidden="true" className={`absolute left-0 top-0.5 size-7 rounded-full grid place-items-center border-[3px] ${p.estado === "hecho" ? "bg-albahaca border-albahaca text-white" : p.estado === "actual" ? "bg-brasa border-brasa latido" : "bg-papel border-linea"}`}>{p.estado === "hecho" ? "✓" : ""}</span>
              <p className={`font-semibold ${p.estado === "pendiente" ? "text-oregano" : ""}`}>{p.titulo}<span className="sr-only">{p.estado === "hecho" ? " (completado)" : p.estado === "actual" ? " (en curso)" : " (pendiente)"}</span></p>
              {p.en && <p className="text-[14px] text-oregano num">{hora(p.en)}</p>}
            </li>
          ))}
        </ol>

        <details className="mt-8 rounded-xl bg-papel border border-linea p-4">
          <summary className="font-semibold cursor-pointer min-h-8">Tu pedido ({cuentaProductos(d.items.reduce((s, i) => s + i.cantidad, 0))})</summary>
          <ul className="mt-2 text-[15px]">{d.items.map((i, k) => <li key={k}><span className="num font-semibold">{i.cantidad}×</span> {i.descripcion}</li>)}</ul>
        </details>
        <p className="text-[13px] text-oregano mt-6">{sinConexion ? "Sin conexión: se actualizará al volver la señal." : `Se actualiza solo. Última consulta ${hora(d.actualizado)}.`} Este enlace es personal: no lo compartas.</p>
      </div>
    </main>
  );
}

/** Boca de horno: la brasa crece mientras el pedido se cocina. */
function Horno({ avance, frio }: { avance: number; frio: boolean }) {
  const r = 10 + 22 * avance;
  return (
    <svg width="104" height="62" viewBox="0 0 104 62" aria-hidden="true">
      <path d="M4 60a48 48 0 0 1 96 0z" fill="#2a2925" />
      <path d="M16 60a36 36 0 0 1 72 0z" fill="#3c3a34" />
      {!frio && <path d={`M${52 - r} 60a${r} ${r} 0 0 1 ${2 * r} 0z`} fill="#e0561c" style={{ transition: "d .8s ease" }} />}
      {!frio && avance > 0.2 && <path d={`M${52 - r * 0.55} 60a${r * 0.55} ${r * 0.55} 0 0 1 ${r * 1.1} 0z`} fill="#f2a15f" />}
    </svg>
  );
}
