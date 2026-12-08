"use client";
// CRM: clientes con su historial, consentimiento de promociones, segmentos, cupones y campañas en borrador.
// Ninguna campaña se envía desde aquí: requiere autorización y solo llega a quien aceptó recibir promociones.
import { useState } from "react";
import { api, useDatos } from "@/lib/cliente";
import { fecha, hoyEc, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, Encabezado, EntradaDolares, ErrorCarga, Insignia, Nota, Panel, Pestanas, Vacio } from "@/components/ui";
import { usePuede } from "@/components/marco";

type Cliente = { id: string; nombre: string; telefono: string | null; email: string | null; consentimiento_marketing: boolean; pedidos: string; total_centavos: string; ultimo_pedido: string | null };
type Datos = { clientes: Cliente[]; segmentos: { clave: string; descripcion: string; clientes: number }[];
  promociones: { id: string; codigo: string; descripcion: string; tipo: string; valor: number; minimo_centavos: string; inicia_en: string; termina_en: string; usos: number; usos_maximos: number | null; activa: boolean }[];
  campanas: { id: string; nombre: string; segmento: string; mensaje: string; destinatarios: number; estado: string; creado_en: string; autor: string }[] };

export function Clientes() {
  const { datos, error, recargar } = useDatos<Datos>("/api/clientes");
  const [vista, setVista] = useState<"clientes" | "promociones" | "campanas">("clientes");
  const [forma, setForma] = useState<null | "cliente" | "promocion" | "campana" | Cliente>(null);
  const [buscar, setBuscar] = useState("");
  const puede = usePuede();
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  const listo = async () => { setForma(null); await recargar(); };
  const lista = datos.clientes.filter((c) => !buscar || `${c.nombre} ${c.telefono ?? ""}`.toLowerCase().includes(buscar.toLowerCase()));
  return (
    <div>
      <Encabezado titulo="Clientes" descripcion="Clientes ficticios de demostración. Las promociones solo se dirigen a quien dio su consentimiento." acciones={<>
        {puede("clientes.gestionar") && <Boton onClick={() => setForma("cliente")}>Nuevo cliente</Boton>}
        {puede("marketing.gestionar") && <><Boton onClick={() => setForma("promocion")}>Nuevo cupón</Boton><Boton variante="primario" onClick={() => setForma("campana")}>Preparar campaña</Boton></>}</>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">{datos.segmentos.map((s) => <div key={s.clave} className="rounded-xl border border-linea bg-papel p-3"><p className="cifra text-[2rem]">{s.clientes}</p><p className="text-[14px] text-carbon-2 leading-tight">{s.descripcion}</p></div>)}</div>
      <Pestanas etiqueta="Sección" valor={vista} alCambiar={setVista} opciones={[{ valor: "clientes", texto: "Clientes", cuenta: datos.clientes.length }, { valor: "promociones", texto: "Cupones", cuenta: datos.promociones.length }, { valor: "campanas", texto: "Campañas", cuenta: datos.campanas.length }]} />
      {vista === "clientes" && <>
        <div className="max-w-xs mb-3"><Campo etiqueta="Buscar por nombre o teléfono">{(id) => <input id={id} className="entrada" value={buscar} onChange={(e) => setBuscar(e.target.value)} />}</Campo></div>
        <Panel sinRelleno>{!lista.length ? <Vacio titulo="Sin clientes" /> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Cliente</th><th>Contacto</th><th className="der">Pedidos</th><th className="der">Consumo</th><th>Último pedido</th><th>Promociones</th><th></th></tr></thead>
          <tbody>{lista.map((c) => <tr key={c.id}><td className="font-semibold">{c.nombre}</td><td className="num text-[14px]">{c.telefono ?? "—"}{c.email ? <span className="block">{c.email}</span> : null}</td><td className="der">{c.pedidos}</td><td className="der">{usd(c.total_centavos)}</td>
            <td className="num">{c.ultimo_pedido ? fecha(c.ultimo_pedido) : "—"}</td><td>{c.consentimiento_marketing ? <Insignia tono="albahaca">Acepta</Insignia> : <Insignia>No acepta</Insignia>}</td>
            <td>{puede("clientes.gestionar") && <Boton variante="fantasma" onClick={() => setForma(c)}>Editar</Boton>}</td></tr>)}</tbody></table></div>}</Panel></>}
      {vista === "promociones" && <Panel sinRelleno>{!datos.promociones.length ? <Vacio titulo="Sin cupones" /> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Código</th><th>Descripción</th><th>Descuento</th><th>Vigencia</th><th className="der">Usos</th></tr></thead>
        <tbody>{datos.promociones.map((p) => <tr key={p.id}><td className="num font-bold">{p.codigo}</td><td>{p.descripcion}</td><td className="num">{p.tipo === "porcentaje" ? `${p.valor} %` : usd(p.valor)}{Number(p.minimo_centavos) ? ` desde ${usd(p.minimo_centavos)}` : ""}</td>
          <td className="num text-[14px]">{fecha(p.inicia_en)} – {fecha(p.termina_en)}</td><td className="der">{p.usos ?? 0}{p.usos_maximos ? ` / ${p.usos_maximos}` : ""}</td></tr>)}</tbody></table></div>}</Panel>}
      {vista === "campanas" && <div className="flex flex-col gap-3">
        <Nota>Las campañas quedan en borrador. Enviarlas requiere autorizar WhatsApp Business y aprobar la plantilla con Meta; hoy no se envía ningún mensaje.</Nota>
        {!datos.campanas.length ? <Vacio titulo="Sin campañas" /> : datos.campanas.map((c) => <Panel key={c.id} titulo={c.nombre} acciones={<Insignia tono="ambar">Borrador</Insignia>}>
          <p className="whitespace-pre-wrap">{c.mensaje}</p><p className="text-[13px] text-oregano mt-2">{datos.segmentos.find((s) => s.clave === c.segmento)?.descripcion} · {c.destinatarios} destinatarios con consentimiento · {c.autor} · {fecha(c.creado_en)}</p></Panel>)}</div>}
      {(forma === "cliente" || (forma && typeof forma === "object")) && <FormaCliente c={typeof forma === "object" ? forma : null} alCerrar={() => setForma(null)} alListo={listo} />}
      {forma === "promocion" && <FormaPromocion alCerrar={() => setForma(null)} alListo={listo} />}
      {forma === "campana" && <FormaCampana segmentos={datos.segmentos} alCerrar={() => setForma(null)} alListo={listo} />}
    </div>
  );
}

function FormaCliente({ c, alCerrar, alListo }: { c: Cliente | null; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ nombre: c?.nombre ?? "", telefono: c?.telefono ?? "", email: c?.email ?? "", direccion: "", consentimiento_marketing: c?.consentimiento_marketing ?? false });
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={c ? `Editar ${c.nombre}` : "Nuevo cliente"}>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Nombre" className="col-span-2">{(id) => <input id={id} className="entrada" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />}</Campo>
        <Campo etiqueta="Teléfono">{(id) => <input id={id} className="entrada num" value={d.telefono} onChange={(e) => setD({ ...d, telefono: e.target.value })} />}</Campo>
        <Campo etiqueta="Correo">{(id) => <input id={id} type="email" className="entrada" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />}</Campo>
        <Campo etiqueta="Dirección" className="col-span-2">{(id) => <input id={id} className="entrada" value={d.direccion} onChange={(e) => setD({ ...d, direccion: e.target.value })} />}</Campo>
      </div>
      <label className="flex items-start gap-2 mt-3"><input type="checkbox" className="size-5 mt-0.5" checked={d.consentimiento_marketing} onChange={(e) => setD({ ...d, consentimiento_marketing: e.target.checked })} />El cliente aceptó recibir promociones (registrar solo si lo dijo expresamente).</label>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Cliente guardado." onClick={async () => { await api("/api/clientes", { accion: "cliente", id: c?.id, ...d, telefono: d.telefono || undefined, email: d.email || undefined }); await alListo(); }}>Guardar cliente</Boton></div>
    </Dialogo>
  );
}

function FormaPromocion({ alCerrar, alListo }: { alCerrar: () => void; alListo: () => Promise<void> }) {
  const hoy = hoyEc();
  const [d, setD] = useState({ codigo: "", descripcion: "", tipo: "porcentaje", valor: "10", inicia_en: hoy, termina_en: hoy, usos_maximos: "" });
  const [minimo, setMinimo] = useState<number | null>(0);
  const [monto, setMonto] = useState<number | null>(null);
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Nuevo cupón">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Código">{(id) => <input id={id} className="entrada uppercase num" value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value.toUpperCase() })} />}</Campo>
        <Campo etiqueta="Tipo">{(id) => <select id={id} className="entrada" value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}><option value="porcentaje">Porcentaje</option><option value="monto">Monto fijo</option></select>}</Campo>
        {d.tipo === "porcentaje" ? <Campo etiqueta="Porcentaje">{(id) => <input id={id} inputMode="numeric" className="entrada num" value={d.valor} onChange={(e) => setD({ ...d, valor: e.target.value.replace(/\D/g, "") })} />}</Campo>
          : <Campo etiqueta="Descuento (USD)">{(id) => <EntradaDolares id={id} centavos={monto} alCambiar={setMonto} />}</Campo>}
        <Campo etiqueta="Compra mínima (USD)">{(id) => <EntradaDolares id={id} centavos={minimo} alCambiar={setMinimo} />}</Campo>
        <Campo etiqueta="Desde">{(id) => <input id={id} type="date" className="entrada" value={d.inicia_en} onChange={(e) => setD({ ...d, inicia_en: e.target.value })} />}</Campo>
        <Campo etiqueta="Hasta">{(id) => <input id={id} type="date" className="entrada" value={d.termina_en} onChange={(e) => setD({ ...d, termina_en: e.target.value })} />}</Campo>
        <Campo etiqueta="Descripción" className="col-span-2">{(id) => <input id={id} className="entrada" value={d.descripcion} onChange={(e) => setD({ ...d, descripcion: e.target.value })} />}</Campo>
        <Campo etiqueta="Usos máximos (vacío = sin límite)">{(id) => <input id={id} inputMode="numeric" className="entrada num" value={d.usos_maximos} onChange={(e) => setD({ ...d, usos_maximos: e.target.value.replace(/\D/g, "") })} />}</Campo>
      </div>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Cupón creado." onClick={async () => {
        await api("/api/clientes", { accion: "promocion", codigo: d.codigo, descripcion: d.descripcion, tipo: d.tipo, valor: d.tipo === "porcentaje" ? Number(d.valor) : monto, minimo_centavos: minimo ?? 0,
          inicia_en: d.inicia_en, termina_en: d.termina_en, usos_maximos: d.usos_maximos ? Number(d.usos_maximos) : null }); await alListo(); }}>Crear cupón</Boton></div>
    </Dialogo>
  );
}

function FormaCampana({ segmentos, alCerrar, alListo }: { segmentos: Datos["segmentos"]; alCerrar: () => void; alListo: () => Promise<void> }) {
  const [d, setD] = useState({ nombre: "", segmento: "todos_con_consentimiento", mensaje: "" });
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo="Preparar campaña">
      <div className="flex flex-col gap-3">
        <Campo etiqueta="Nombre interno">{(id) => <input id={id} className="entrada" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} />}</Campo>
        <Campo etiqueta="A quién">{(id) => <select id={id} className="entrada" value={d.segmento} onChange={(e) => setD({ ...d, segmento: e.target.value })}>{segmentos.map((s) => <option key={s.clave} value={s.clave}>{s.descripcion} ({s.clientes})</option>)}</select>}</Campo>
        <Campo etiqueta="Mensaje" ayuda={`${d.mensaje.length}/1000`}>{(id) => <textarea id={id} className="entrada" maxLength={1000} value={d.mensaje} onChange={(e) => setD({ ...d, mensaje: e.target.value })} />}</Campo>
      </div>
      <p className="text-[13px] text-oregano mt-2">Se guarda como borrador. No se envía nada.</p>
      <div className="flex justify-end gap-2 mt-4"><Boton variante="fantasma" onClick={alCerrar}>Volver</Boton><Boton variante="primario" exito="Campaña guardada como borrador." onClick={async () => { await api("/api/clientes", { accion: "campana", ...d }); await alListo(); }}>Guardar borrador</Boton></div>
    </Dialogo>
  );
}
