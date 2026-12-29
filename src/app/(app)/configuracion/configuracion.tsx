"use client";
import { useEffect, useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { Boton, Campo, Cargando, Encabezado, EntradaDolares, ErrorCarga, Nota, Panel } from "@/components/ui";

type Config = { nombre_comercial: string; tiempo_preparacion_min: number; tiempo_preparacion_max: number; capacidad_pedidos_simultaneos: number; minutos_extra_por_carga: number; reserva_minutos: number; envio_centavos: number; devolucion_limite_caja_centavos: number; usa_horno_como_estado: boolean;
  transferencia: { banco: string; tipo_cuenta: string; numero: string; titular: string; identificacion: string; instrucciones: string }; bancos_aceptados: string[] };

export function Configuracion() {
  const { datos, error, recargar } = useDatos<{ config: Config }>("/api/configuracion");
  const [c, setC] = useState<Config | null>(null);
  const [bancos, setBancos] = useState("");
  useEffect(() => { if (datos) { setC(datos.config); setBancos(datos.config.bancos_aceptados.join("\n")); } }, [datos]);
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!c) return <Cargando />;
  const num = (k: keyof Config) => (id: string) => <input id={id} type="number" inputMode="numeric" className="entrada num" value={c[k] as number} onChange={(e) => setC({ ...c, [k]: Number(e.target.value) })} />;
  const tr = (k: keyof Config["transferencia"]) => (id: string) => <input id={id} className="entrada" value={c.transferencia[k]} onChange={(e) => setC({ ...c, transferencia: { ...c.transferencia, [k]: e.target.value } })} />;
  return (
    <div>
      <Encabezado titulo="Configuración" descripcion="Parámetros de operación que decide la propietaria. Los cambios quedan en la auditoría."
        acciones={<Boton variante="primario" exito="Configuración guardada." onClick={async () => { await api("/api/configuracion", { config: c }); await recargar(); }}>Guardar cambios</Boton>} />
      <div className="grid lg:grid-cols-2 gap-5">
        <Panel titulo="Cocina y tiempos">
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Tiempo mínimo (min)">{num("tiempo_preparacion_min")}</Campo>
            <Campo etiqueta="Tiempo máximo (min)" ayuda="Pasado este tiempo el pedido se marca demorado.">{num("tiempo_preparacion_max")}</Campo>
            <Campo etiqueta="Pedidos simultáneos sin demora">{num("capacidad_pedidos_simultaneos")}</Campo>
            <Campo etiqueta="Minutos extra por carga">{num("minutos_extra_por_carga")}</Campo>
          </div>
          <label className="flex items-center gap-2 mt-4"><input type="checkbox" className="size-5" checked={c.usa_horno_como_estado} onChange={(e) => setC({ ...c, usa_horno_como_estado: e.target.checked })} />Mostrar la etapa “En el horno” en el Tracker</label>
        </Panel>
        <Panel titulo="WhatsApp y domicilio">
          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Reserva de insumos (min)" ayuda="Tiempo que se apartan los insumos esperando la transferencia.">{num("reserva_minutos")}</Campo>
            <Campo etiqueta="Valor del domicilio propuesto (USD)" ayuda="Caja lo ve ya escrito en cada pedido a domicilio y puede cambiarlo. Mínimo $1,50.">{(id) => <EntradaDolares id={id} centavos={c.envio_centavos} alCambiar={(v) => setC({ ...c, envio_centavos: v ?? 0 })} />}</Campo>
            <Campo etiqueta="Devolución que caja registra sola (USD)" ayuda="Por encima de este valor la devolución la autoriza administración o la propietaria.">{(id) => <EntradaDolares id={id} centavos={c.devolucion_limite_caja_centavos} alCambiar={(v) => setC({ ...c, devolucion_limite_caja_centavos: v ?? 0 })} />}</Campo>
          </div>
        </Panel>
        <Panel titulo="Datos para transferencias">
          <Nota>Estos datos los envía el bot al cliente. Usa solo la cuenta real del negocio cuando Presidencia autorice operar; hoy son datos de prueba.</Nota>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <Campo etiqueta="Banco">{tr("banco")}</Campo><Campo etiqueta="Tipo de cuenta">{tr("tipo_cuenta")}</Campo>
            <Campo etiqueta="Número de cuenta">{tr("numero")}</Campo><Campo etiqueta="Titular">{tr("titular")}</Campo>
            <Campo etiqueta="Cédula o RUC del titular">{tr("identificacion")}</Campo><Campo etiqueta="Instrucciones">{tr("instrucciones")}</Campo>
          </div>
        </Panel>
        <Panel titulo="Bancos donde caja verifica abonos">
          <Campo etiqueta="Un banco por línea">{(id) => <textarea id={id} className="entrada" value={bancos} onChange={(e) => { setBancos(e.target.value); setC({ ...c, bancos_aceptados: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) }); }} />}</Campo>
          <Campo etiqueta="Nombre comercial" className="mt-3">{(id) => <input id={id} className="entrada" value={c.nombre_comercial} onChange={(e) => setC({ ...c, nombre_comercial: e.target.value })} />}</Campo>
        </Panel>
      </div>
    </div>
  );
}
