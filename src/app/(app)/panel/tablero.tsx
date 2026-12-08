"use client";
// Panel ejecutivo: el día (o el período) de la pizzería en una pantalla. Todo sale de los mismos registros que
// caja y cocina; los costos son los consumos reales del kardex.
import { useState } from "react";
import Link from "next/link";
import { useDatos } from "@/lib/cliente";
import { CANAL, ESTADO, MODALIDAD, cuenta, hoyEc, menos, usd } from "@/lib/etiquetas";
import { Cargando, Encabezado, ErrorCarga, Icono, Nota, Panel, Pestanas } from "@/components/ui";

type Monto = { cantidad: number; importe_centavos: number };
type Datos = {
  finanzas: { ventas_centavos: number; pedidos: number; ticket_medio_centavos: number; pedidos_recibidos: Monto; en_proceso: Monto; reservas_whatsapp_pendientes: Monto; cancelaciones: Monto;
    venta_realizada: { base_neta_centavos: number; iva_centavos: number }; costo: { real_centavos: number; estimado_centavos: number; pedidos_sin_costo: number };
    comisiones: { reales_centavos: number; estimadas_centavos: number; pedidos_sin_comision: number }; mermas_centavos: number; gastos_centavos: number; devoluciones_base_centavos: number;
    resultado_operativo_centavos: number | null; resultado: { estado: "completo" | "estimado" | "incompleto"; faltantes: string[] }; nota: string };
  top: { producto: string; tamano: string | null; unidades: number; ventas_centavos: number; costo_centavos: number | null; margen_pct: number | null }[];
  horas: { hora: number; pedidos: number; total: string }[]; ventas_por_canal: { canal: string; pedidos: number; ventas_centavos: number }[]; por_modalidad: { modalidad: string; pedidos: number }[];
  activos: { estado: string; n: number }[]; tiempos: { promedio_min: number | null; demorados: number; medidos: number };
  alertas: Record<string, { codigo?: string; nombre?: string; numero?: number; caduca_en?: string }[]>;
};

const rango = (r: string) => {
  const h = hoyEc();
  if (r === "hoy") return { desde: h, hasta: h };
  const d = new Date(`${h}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - (r === "semana" ? 6 : 29));
  return { desde: d.toISOString().slice(0, 10), hasta: h };
};

export function Tablero() {
  const [periodo, setPeriodo] = useState<"hoy" | "semana" | "mes">("hoy");
  const { datos, error, recargar } = useDatos<Datos>(`/api/panel?${new URLSearchParams(rango(periodo))}`, { vivo: true, intervalo: 60000 });
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const f = datos.finanzas;
  const a = datos.alertas;
  const alertas = [
    a.transferencias?.length && { texto: cuenta(a.transferencias.length, "transferencia por verificar", "transferencias por verificar"), href: "/caja" },
    a.externos_por_aceptar?.length && { texto: cuenta(a.externos_por_aceptar.length, "pedido de plataforma por aceptar", "pedidos de plataforma por aceptar"), href: "/caja" },
    a.demorados?.length && { texto: cuenta(a.demorados.length, "pedido pasó su tiempo estimado", "pedidos pasaron su tiempo estimado"), href: "/cocina" },
    a.impresion?.length && { texto: cuenta(a.impresion.length, "impresión con error o sin confirmar", "impresiones con error o sin confirmar"), href: "/impresion" },
    a.stock_bajo?.length && { texto: `Stock bajo: ${a.stock_bajo.slice(0, 4).map((x) => x.nombre).join(", ")}${a.stock_bajo.length > 4 ? "…" : ""}`, href: "/inventario" },
    a.lotes_vencidos?.length && { texto: cuenta(a.lotes_vencidos.length, "lote vencido con existencia: registrar merma", "lotes vencidos con existencia: registrar merma"), href: "/inventario" },
    a.lotes_por_vencer?.length && { texto: cuenta(a.lotes_por_vencer.length, "lote vence en 3 días", "lotes vencen en 3 días"), href: "/inventario" },
    a.fiscal_pendiente?.length && { texto: cuenta(a.fiscal_pendiente.length, "venta cobrada sin comprobante autorizado", "ventas cobradas sin comprobante autorizado"), href: "/facturacion" },
  ].filter(Boolean) as { texto: string; href: string }[];
  const maxHora = Math.max(1, ...datos.horas.map((h) => Number(h.total)));
  // horario habitual 11–23 h, ampliado si hubo ventas fuera de él
  const hDesde = Math.min(11, ...datos.horas.map((h) => h.hora)), hHasta = Math.max(23, ...datos.horas.map((h) => h.hora));
  const maxCanal = Math.max(1, ...datos.ventas_por_canal.map((c) => Number(c.ventas_centavos)));
  return (
    <div>
      <Encabezado titulo="Panel" descripcion="Datos de demostración: ventas, costos y precios son ficticios. Solo se muestran cifras registradas; no hay proyecciones ni tendencias." acciones={
        <Pestanas etiqueta="Período" valor={periodo} alCambiar={setPeriodo} opciones={[{ valor: "hoy", texto: "Hoy" }, { valor: "semana", texto: "7 días" }, { valor: "mes", texto: "30 días" }]} />} />
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6" aria-label="Cifras del período">
        <Cifra titulo="Ventas realizadas" valor={usd(f.ventas_centavos)} detalle={`${cuenta(f.pedidos, "pedido finalizado", "pedidos finalizados")} · IVA incluido`} grande />
        <Cifra titulo="Pedidos recibidos" valor={String(f.pedidos_recibidos.cantidad)} detalle={`${f.en_proceso.cantidad} en proceso · ${f.cancelaciones.cantidad} cancelados`} />
        <Cifra titulo="Ticket medio" valor={f.pedidos ? usd(f.ticket_medio_centavos) : "—"} detalle={f.pedidos ? "Sobre ventas realizadas" : "Sin ventas realizadas"} />
        <Cifra titulo="Tiempo de cocina" valor={datos.tiempos.promedio_min == null ? "—" : `${datos.tiempos.promedio_min} min`} detalle={datos.tiempos.medidos ? `${datos.tiempos.demorados} de ${datos.tiempos.medidos} fuera de tiempo` : "Sin pedidos medidos"} />
        <Cifra titulo="Resultado operativo" valor={f.resultado_operativo_centavos == null ? "Incompleto" : usd(f.resultado_operativo_centavos)} aviso={f.resultado.estado !== "completo"}
          detalle={f.resultado.estado === "incompleto" ? "Faltan datos: ver detalle" : f.resultado.estado === "estimado" ? "Incluye comisiones estimadas" : "Con datos completos"} />
      </section>
      <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-5">
        <div className="flex flex-col gap-5">
          <Panel titulo="Pedidos recibidos por hora" acciones={<span className="text-[13px] text-oregano">Importe de pedidos no cancelados; no son ventas realizadas</span>}>
            {datos.horas.length === 0 ? <p className="text-oregano">Todavía no hay pedidos en este período.</p> : (
              <div className="flex items-end gap-[2px] h-44 pt-5" role="img" aria-label={`Pedidos recibidos por hora: ${datos.horas.map((h) => `${h.hora}h ${usd(h.total)}`).join(", ")}`}>
                {Array.from({ length: hHasta - hDesde + 1 }, (_, i) => i + hDesde).map((hr) => {
                  const h = datos.horas.find((x) => x.hora === hr);
                  const v = Number(h?.total ?? 0);
                  return (
                    <div key={hr} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group relative">
                      {v > 0 && <span className={`absolute -top-4 z-10 ${hr > (hDesde + hHasta) / 2 ? "right-0" : "left-0"} whitespace-nowrap rounded-md bg-carbon text-papel px-1.5 py-0.5 text-[11px] num hidden group-hover:block pointer-events-none`}>{h?.pedidos} · {usd(v)}</span>}
                      <div className="w-full max-w-7 rounded-t-[4px] bg-brasa-viva group-hover:bg-brasa" style={{ height: `${(v / maxHora) * 100}%`, minHeight: v ? 3 : 0 }} title={`${hr}:00 · ${h?.pedidos ?? 0} pedidos · ${usd(v)}`} />
                      <span className={`text-[11px] num text-oregano mt-1 ${hr % 3 ? "max-sm:invisible" : ""}`}>{hr}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
          <Panel titulo="Productos más vendidos" sinRelleno>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Producto</th><th className="der">Unidades</th><th className="der">Ventas</th><th className="der">Costo real</th><th className="der">Margen</th></tr></thead>
              <tbody>{datos.top.map((t, i) => <tr key={i}><td>{t.producto}{t.tamano ? ` ${t.tamano.toLowerCase()}` : ""}</td><td className="der">{t.unidades}</td><td className="der">{usd(t.ventas_centavos)}</td><td className="der">{t.costo_centavos == null ? "Pendiente" : usd(t.costo_centavos)}</td><td className="der">{t.margen_pct == null ? "—" : `${t.margen_pct} %`}</td></tr>)}</tbody></table></div>
            {!datos.top.length && <p className="text-oregano px-4 pb-4">Sin ventas en el período.</p>}
          </Panel>
        </div>
        <div className="flex flex-col gap-5">
          <Panel titulo="Ahora en la pizzería">
            {datos.activos.length ? <ul className="grid grid-cols-2 gap-2">{datos.activos.map((x) => <li key={x.estado} className="rounded-[12px] bg-harina px-3 py-2"><span className="cifra text-[1.9rem]">{x.n}</span> <span className="text-[14px]">{ESTADO[x.estado]}</span></li>)}</ul> : <p className="text-oregano">No hay pedidos en curso.</p>}
          </Panel>
          <Panel titulo="Necesita atención">
            {alertas.length ? <ul className="flex flex-col gap-1.5">{alertas.map((x, i) => <li key={i}><Link href={x.href} className="flex items-start gap-2 rounded-[10px] px-2 py-1.5 hover:bg-brasa-claro"><Icono nombre="alerta" tam={18} className="mt-0.5 shrink-0 text-brasa" />{x.texto}</Link></li>)}</ul> : <p className="text-oregano">Todo en orden.</p>}
          </Panel>
          <Panel titulo="Ventas realizadas por canal">
            <ul className="flex flex-col gap-3">{["mostrador", "whatsapp", "pedidosya", "ubereats"].map((c) => {
              const x = datos.ventas_por_canal.find((y) => y.canal === c);
              const v = Number(x?.ventas_centavos ?? 0);
              return <li key={c}><div className="flex justify-between text-[14px]"><span>{CANAL[c]} <span className="text-oregano">· {cuenta(x?.pedidos ?? 0, "pedido", "pedidos")}</span></span><span className="num font-semibold">{usd(v)}</span></div>
                <div className="h-2.5 rounded-full bg-harina-2 mt-1"><div className="h-full rounded-full bg-carbon" style={{ width: `${(v / maxCanal) * 100}%` }} /></div></li>;
            })}</ul>
            <p className="text-[14px] mt-4 text-carbon-2">Pedidos recibidos por modalidad: {datos.por_modalidad.length ? datos.por_modalidad.map((m) => `${MODALIDAD[m.modalidad]} ${m.pedidos}`).join(" · ") : "sin pedidos"}</p>
          </Panel>
          <Panel titulo="Del ingreso al resultado">
            <dl className="grid grid-cols-[1fr_auto] gap-y-1 num text-[15px]">
              <dt>Ventas realizadas, base neta de IVA</dt><dd className="text-right">{usd(f.venta_realizada.base_neta_centavos)}</dd>
              {f.devoluciones_base_centavos > 0 && <><dt>Devoluciones</dt><dd className="text-right">{menos(f.devoluciones_base_centavos)}</dd></>}
              <dt>Costo de producción{f.costo.pedidos_sin_costo ? <span className="text-tomate-2"> (incompleto)</span> : ""}</dt><dd className="text-right">{menos(f.costo.real_centavos)}</dd>
              <dt>Comisiones de plataformas{f.comisiones.estimadas_centavos ? <span className="text-ambar"> (incluye estimadas)</span> : ""}</dt><dd className="text-right">{menos(f.comisiones.reales_centavos + f.comisiones.estimadas_centavos)}</dd>
              <dt>Mermas</dt><dd className="text-right">{menos(f.mermas_centavos)}</dd>
              <dt>Gastos registrados</dt><dd className="text-right">{menos(f.gastos_centavos)}</dd>
              <dt className="font-semibold border-t border-linea pt-1">Resultado operativo</dt><dd className="text-right font-semibold border-t border-linea pt-1">{f.resultado_operativo_centavos == null ? "Incompleto" : usd(f.resultado_operativo_centavos)}</dd>
            </dl>
            {f.resultado.faltantes.length > 0 && <div className="mt-3"><Nota tono="ambar"><strong>No se calcula el resultado porque faltan datos:</strong><ul className="list-disc pl-5 mt-1">{f.resultado.faltantes.map((x) => <li key={x}>{x}</li>)}</ul></Nota></div>}
            <div className="mt-3"><Nota tono="neutro">{f.nota}</Nota></div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Cifra({ titulo, valor, detalle, grande, aviso }: { titulo: string; valor: string; detalle?: string; grande?: boolean; aviso?: boolean }) {
  return (
    <div className={`rounded-[16px] p-4 ${grande ? "bg-carbon text-papel col-span-2 lg:col-span-1 bg-[radial-gradient(90%_80%_at_100%_100%,rgb(217_90_40/.35),transparent_70%)]" : aviso ? "bg-ambar-claro border border-ambar/40" : "bg-papel border border-linea"}`}>
      <p className={`text-[14px] font-semibold ${grande ? "text-[#e9dfd0]" : "text-carbon-2"}`}>{titulo}</p>
      <p className="cifra text-[2.3rem] mt-1.5">{valor}</p>
      {detalle && <p className={`text-[13px] mt-1 ${grande ? "text-[#e9dfd0]" : aviso ? "text-[#6e4708]" : "text-oregano"}`}>{detalle}</p>}
    </div>
  );
}
