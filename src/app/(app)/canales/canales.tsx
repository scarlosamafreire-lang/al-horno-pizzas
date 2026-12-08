"use client";
// Canales: estado de integraciones, bandeja y simulador del bot de WhatsApp, simulador y contingencia manual de
// PedidosYa / Uber Eats, mapeo de productos y registro de eventos entrantes. Nada se envía a terceros.
import { useEffect, useRef, useState } from "react";
import { api, useDatos, claveUnica } from "@/lib/cliente";
import { CANAL, fechaHora, hora, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Encabezado, EntradaDolares, ErrorCarga, Insignia, Nota, Panel, Pestanas, Vacio, useAvisos } from "@/components/ui";
import { usePuede } from "@/components/marco";

type Conv = { telefono: string; derivada_a_humano: boolean; motivo_derivacion: string | null; actualizado_en: string; paso: string; mensajes: { direccion: string; texto: string; en: string }[] | null };
type Mapeo = { id: string; canal: string; codigo_externo: string; producto: string | null; tamano: string | null; extra: string | null };
type Datos = { integraciones: { canal: string; estado: string; real_habilitado: boolean; comision_pct: string | null; notas: string }[]; eventos: { id: string; canal: string; id_evento: string; recibido_en: string; firma_valida: boolean; simulado: boolean; tipo: string; resultado: string; pedido: number | null }[]; mapeos: Mapeo[]; conversaciones: Conv[] };

export function Canales() {
  const { datos, error, recargar } = useDatos<Datos>("/api/canales", { vivo: true, intervalo: 15000 });
  const [vista, setVista] = useState<"whatsapp" | "plataformas" | "mapeo" | "eventos">("whatsapp");
  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;
  return (
    <div>
      <Encabezado titulo="Canales" descripcion="WhatsApp es el único bot propio. PedidosYa y Uber Eats quedan preparados y apagados hasta que Presidencia autorice cada integración." />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        {datos.integraciones.map((i) => (
          <div key={i.canal} className="rounded-xl border border-linea bg-papel p-3">
            <p className="font-semibold">{CANAL[i.canal] ?? (i.canal === "sri" ? "SRI" : "Banco")}</p>
            <p className="mt-1">{i.real_habilitado ? <Insignia tono="brasa">Conexión real activa</Insignia> : i.estado === "simulador" ? <Insignia tono="ambar">Solo simulador</Insignia> : <Insignia>Desactivada</Insignia>}</p>
            {(i.canal === "pedidosya" || i.canal === "ubereats") && <p className="text-[13px] text-oregano mt-1">Comisión: {i.comision_pct == null ? "sin contrato cargado" : `${i.comision_pct} %`}</p>}
          </div>
        ))}
      </div>
      <Pestanas etiqueta="Sección" valor={vista} alCambiar={setVista} opciones={[{ valor: "whatsapp", texto: "WhatsApp" }, { valor: "plataformas", texto: "PedidosYa y Uber Eats" }, { valor: "mapeo", texto: "Mapeo de productos" }, { valor: "eventos", texto: "Eventos recibidos", cuenta: datos.eventos.length }]} />
      {vista === "whatsapp" && <WhatsApp conversaciones={datos.conversaciones} recargar={recargar} />}
      {vista === "plataformas" && <Plataformas mapeos={datos.mapeos} recargar={recargar} />}
      {vista === "mapeo" && <MapeoProductos mapeos={datos.mapeos} recargar={recargar} />}
      {vista === "eventos" && (
        <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla">
          <thead><tr><th>Recibido</th><th>Canal</th><th>Tipo</th><th>Evento</th><th>Origen</th><th>Resultado</th><th>Pedido</th></tr></thead>
          <tbody>{datos.eventos.map((e) => <tr key={e.id}><td className="num whitespace-nowrap">{fechaHora(e.recibido_en)}</td><td>{CANAL[e.canal]}</td><td>{e.tipo}</td><td className="num text-[13px] break-all">{e.id_evento}</td>
            <td>{e.simulado ? <Insignia tono="ambar">Simulado</Insignia> : e.firma_valida ? <Insignia tono="albahaca">Firma válida</Insignia> : <Insignia>Ingreso manual</Insignia>}</td><td>{e.resultado}</td><td className="num">{e.pedido ? `#${e.pedido}` : "—"}</td></tr>)}</tbody>
        </table></div>{!datos.eventos.length && <Vacio titulo="Sin eventos" />}</Panel>
      )}
    </div>
  );
}

function WhatsApp({ conversaciones, recargar }: { conversaciones: Conv[]; recargar: () => Promise<void> }) {
  const [tel, setTel] = useState(conversaciones[0]?.telefono ?? "+593990000001");
  const [texto, setTexto] = useState("");
  const [modo, setModo] = useState<"cliente" | "equipo">("cliente");
  const puede = usePuede();
  const avisar = useAvisos();
  const fin = useRef<HTMLDivElement>(null);
  const conv = conversaciones.find((c) => c.telefono === tel);
  useEffect(() => { fin.current?.scrollIntoView({ block: "end" }); }, [conv?.mensajes?.length]);
  const enviar = async (t: string, imagen = false) => {
    if (modo === "equipo" && !imagen) await api("/api/canales", { accion: "whatsapp_responder", telefono: tel, texto: t });
    else await api("/api/canales", { accion: "whatsapp_simular", telefono: tel, texto: t, imagen });
    setTexto(""); await recargar();
  };
  return (
    <div className="grid lg:grid-cols-[280px_1fr] gap-5">
      <Panel titulo="Conversaciones" sinRelleno>
        <ul>{conversaciones.map((c) => (
          <li key={c.telefono}><button onClick={() => setTel(c.telefono)} aria-current={c.telefono === tel || undefined} className={`w-full text-left px-4 py-2.5 border-t border-harina-2 ${c.telefono === tel ? "bg-albahaca-claro" : "hover:bg-harina"}`}>
            <span className="num font-semibold">{c.telefono}</span>{c.derivada_a_humano && <Insignia tono="brasa" className="ml-2">Asesor</Insignia>}
            <span className="block text-[13px] text-oregano">Paso: {c.paso} · {hora(c.actualizado_en)}</span></button></li>))}</ul>
        <div className="p-4 border-t border-harina-2">
          <Campo etiqueta="Simular otro número">{(id) => <input id={id} className="entrada num" value={tel} onChange={(e) => setTel(e.target.value.replace(/[^\d+]/g, ""))} />}</Campo>
        </div>
      </Panel>
      <Panel titulo={<>Chat con <span className="num">{tel}</span></>} acciones={conv && puede("canales.simular") && <Boton variante="fantasma" onClick={async () => { await api("/api/canales", { accion: "whatsapp_derivacion", telefono: tel, derivada: !conv.derivada_a_humano }); await recargar(); }}>{conv.derivada_a_humano ? "Devolver al bot" : "Atender como asesor"}</Boton>}>
        <Nota>Simulador: los mensajes del bot quedan en esta bandeja y no se envían por WhatsApp. Para probar, escribe como cliente: “hola”, elige números del menú y al final avisa la transferencia.</Nota>
        <div className="mt-3 h-[420px] overflow-y-auto rounded-xl bg-[#e7e9e1] p-3 flex flex-col gap-2" aria-live="polite">
          {(conv?.mensajes ?? []).map((m, i) => (
            <div key={i} className={`max-w-[85%] rounded-xl px-3 py-2 whitespace-pre-wrap text-[15px] ${m.direccion === "entrante" ? "self-end bg-albahaca text-white rounded-br-sm" : "self-start bg-papel rounded-bl-sm"}`}>
              {m.texto}<span className={`block text-right text-[11px] mt-1 ${m.direccion === "entrante" ? "text-albahaca-claro" : "text-oregano"}`}>{hora(m.en)}</span>
            </div>))}
          {!conv?.mensajes?.length && <p className="text-oregano text-center my-auto">Escribe “hola” como cliente para empezar.</p>}
          <div ref={fin} />
        </div>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) void enviar(texto.trim()).catch((x) => avisar((x as Error).message, "error")); }}>
          <div role="radiogroup" aria-label="Escribir como" className="flex rounded-lg bg-harina-2 p-1">
            {(["cliente", "equipo"] as const).map((m) => <button type="button" key={m} role="radio" aria-checked={modo === m} onClick={() => setModo(m)} className={`px-3 min-h-9 rounded-md text-[14px] font-semibold ${modo === m ? "bg-papel" : ""}`}>{m === "cliente" ? "Como cliente" : "Como equipo"}</button>)}
          </div>
          <label className="sr-only" htmlFor="msg">Mensaje</label>
          <input id="msg" className="entrada flex-1 min-w-48" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={modo === "cliente" ? "Mensaje del cliente" : "Respuesta del equipo"} />
          <Boton type="submit" variante="primario">Enviar</Boton>
          {modo === "cliente" && <Boton onClick={() => enviar("Ya transferí, adjunto comprobante", true)}>Cliente envía captura</Boton>}
        </form>
      </Panel>
    </div>
  );
}

function Plataformas({ mapeos, recargar }: { mapeos: Mapeo[]; recargar: () => Promise<void> }) {
  const [canal, setCanal] = useState<"pedidosya" | "ubereats">("pedidosya");
  const productos = mapeos.filter((m) => m.canal === canal && m.producto);
  const extras = mapeos.filter((m) => m.canal === canal && m.extra);
  const [lineas, setLineas] = useState<{ codigo: string; cantidad: number; modificadores: string[] }[]>([]);
  const [entrega, setEntrega] = useState<"delivery" | "pickup">("delivery");
  const [total, setTotal] = useState<number | null>(null);
  const [idExterno, setIdExterno] = useState(() => `SIM-${Math.floor(Math.random() * 900000 + 100000)}`);
  const [ultimo, setUltimo] = useState<{ id_evento: string; pedido: unknown; canal: string } | null>(null);
  const avisar = useAvisos();
  const puede = usePuede();
  useEffect(() => { setLineas([]); }, [canal]);
  const local = canal === "pedidosya" ? "PY-LOCAL-DEMO" : "UE-STORE-DEMO";
  const armar = () => ({ id_externo: idExterno, local_externo: local, tipo_entrega: entrega, items: lineas, total_centavos: total ?? 0, pagado: true });
  const enviar = async (accion: "externo_simular" | "externo_manual", idEvento?: string, pedido?: unknown) => {
    const id_evento = idEvento ?? `evt-${claveUnica()}`;
    const ped = pedido ?? armar();
    const r = await api<{ numero?: number; duplicado: boolean; faltan?: string[]; advertencias?: string[] }>("/api/canales", { accion, canal, id_evento, pedido: ped });
    if (r.duplicado) avisar(r.advertencias?.[0] ?? "Evento repetido: no se creó otro pedido.");
    else avisar(`Pedido #${r.numero} recibido de ${CANAL[canal]}${r.faltan?.length ? ` con códigos sin mapear: ${r.faltan.join(", ")}` : ""}.`);
    if (accion === "externo_simular") setUltimo({ id_evento, pedido: ped, canal });
    if (!idEvento) setIdExterno(`SIM-${Math.floor(Math.random() * 900000 + 100000)}`);
    await recargar();
  };
  return (
    <div className="grid lg:grid-cols-[1.3fr_1fr] gap-5">
      <Panel titulo="Pedido de plataforma">
        <Nota>Simula lo que enviaría la plataforma. El adaptador real (webhook firmado) responde 423 mientras la integración esté desactivada.</Nota>
        <div className="grid grid-cols-2 gap-3 mt-4">
          <Campo etiqueta="Plataforma">{(id) => <select id={id} className="entrada" value={canal} onChange={(e) => setCanal(e.target.value as typeof canal)}><option value="pedidosya">PedidosYa</option><option value="ubereats">Uber Eats</option></select>}</Campo>
          <Campo etiqueta="Entrega">{(id) => <select id={id} className="entrada" value={entrega} onChange={(e) => setEntrega(e.target.value as typeof entrega)}><option value="delivery">Reparto (a domicilio)</option><option value="pickup">Retiro en local</option></select>}</Campo>
          <Campo etiqueta="Identificador externo">{(id) => <input id={id} className="entrada num" value={idExterno} onChange={(e) => setIdExterno(e.target.value)} />}</Campo>
          <Campo etiqueta="Total cobrado por la plataforma (USD)">{(id) => <EntradaDolares id={id} centavos={total} alCambiar={setTotal} />}</Campo>
        </div>
        <h3 className="font-semibold mt-4 mb-2">Productos (códigos de la plataforma)</h3>
        <div className="flex flex-wrap gap-2">{productos.map((m) => <button key={m.id} className="rounded-lg border border-linea px-3 min-h-10 hover:border-albahaca" onClick={() => setLineas((l) => [...l, { codigo: m.codigo_externo, cantidad: 1, modificadores: [] }])}>
          <span className="num text-[13px]">{m.codigo_externo}</span> <span className="text-oregano text-[13px]">{m.producto}{m.tamano ? ` ${m.tamano}` : ""}</span></button>)}
          <button className="rounded-lg border border-dashed border-pomodoro/60 px-3 min-h-10 text-pomodoro text-[14px]" onClick={() => setLineas((l) => [...l, { codigo: `${canal === "pedidosya" ? "PY" : "UE"}-SIN-MAPEO`, cantidad: 1, modificadores: [] }])}>Código sin mapear</button></div>
        <ul className="mt-3 flex flex-col gap-2">{lineas.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-harina px-3 py-2">
            <span className="num font-semibold">{l.cantidad}× {l.codigo}</span>
            {extras.map((e) => { const on = l.modificadores.includes(e.codigo_externo); return <button key={e.id} aria-pressed={on} className={`rounded-md px-2 min-h-8 text-[13px] border ${on ? "bg-brasa-claro border-brasa" : "border-linea"}`} onClick={() => setLineas((ls) => ls.map((x, j) => j !== i ? x : { ...x, modificadores: on ? x.modificadores.filter((y) => y !== e.codigo_externo) : [...x.modificadores, e.codigo_externo] }))}>+ {e.extra}</button>; })}
            <button className="ml-auto text-pomodoro underline text-[14px]" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}>Quitar</button>
          </li>))}</ul>
        <div className="flex flex-wrap gap-2 mt-4">
          {puede("canales.simular") && <Boton variante="primario" disabled={!lineas.length || total == null} onClick={() => enviar("externo_simular")}>Simular pedido entrante</Boton>}
          {puede("pedidos.gestionar") && <Boton disabled={!lineas.length || total == null} onClick={() => enviar("externo_manual")}>Registrar manualmente (contingencia)</Boton>}
        </div>
        <p className="text-[13px] text-oregano mt-2">La contingencia manual sirve cuando la plataforma funciona pero el adaptador no: se transcribe el pedido con su identificador externo y nunca se duplica.</p>
      </Panel>
      <Panel titulo="Pruebas de robustez">
        {!ultimo ? <p className="text-oregano">Simula un pedido para habilitar estas pruebas.</p> : <div className="flex flex-col gap-3">
          <p className="text-[14px]">Último evento: <span className="num break-all">{ultimo.id_evento}</span></p>
          <Boton onClick={() => enviar("externo_simular", ultimo.id_evento, ultimo.pedido)}>Reenviar el mismo evento</Boton>
          <Boton onClick={() => enviar("externo_simular", `evt-${claveUnica()}`, ultimo.pedido)}>Mismo pedido con otro evento</Boton>
          <Boton variante="peligro" onClick={async () => { const p = ultimo.pedido as { id_externo: string; local_externo: string }; await api("/api/canales", { accion: "externo_cancelar", canal: ultimo.canal, id_externo: p.id_externo, local_externo: p.local_externo, motivo: "Cliente canceló en la app" }); avisar("Cancelación de la plataforma aplicada."); await recargar(); }}>La plataforma cancela el pedido</Boton>
          <p className="text-[13px] text-oregano">Esperado: el reenvío y el pedido repetido no crean un segundo pedido; la cancelación libera insumos o registra merma si ya estaba en producción.</p>
        </div>}
      </Panel>
    </div>
  );
}

function MapeoProductos({ mapeos, recargar }: { mapeos: Mapeo[]; recargar: () => Promise<void> }) {
  const cat = useDatos<{ productos: { id: string; nombre: string; variantes: { tamano_id: string | null; tamano: string }[] }[]; extras: { id: string; nombre: string }[] }>("/api/catalogo").datos;
  const [canal, setCanal] = useState("pedidosya"), [codigo, setCodigo] = useState(""), [tipo, setTipo] = useState<"producto" | "extra">("producto"), [prod, setProd] = useState(""), [tam, setTam] = useState(""), [extra, setExtra] = useState("");
  const puede = usePuede();
  const p = cat?.productos.find((x) => x.id === prod);
  return (
    <div className="grid lg:grid-cols-[1.4fr_1fr] gap-5">
      <Panel sinRelleno><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla: desplázala con las flechas si no cabe"><table className="tabla"><thead><tr><th>Plataforma</th><th>Código externo</th><th>Equivale a</th></tr></thead>
        <tbody>{mapeos.map((m) => <tr key={m.id}><td>{CANAL[m.canal]}</td><td className="num">{m.codigo_externo}</td><td>{m.producto ? `${m.producto}${m.tamano ? ` · ${m.tamano}` : ""}` : `Extra: ${m.extra}`}</td></tr>)}</tbody></table></div></Panel>
      {puede("canales.gestionar") && <Panel titulo="Agregar o corregir equivalencia">
        <div className="flex flex-col gap-3">
          <Campo etiqueta="Plataforma">{(id) => <select id={id} className="entrada" value={canal} onChange={(e) => setCanal(e.target.value)}><option value="pedidosya">PedidosYa</option><option value="ubereats">Uber Eats</option></select>}</Campo>
          <Campo etiqueta="Código en la plataforma">{(id) => <input id={id} className="entrada num" value={codigo} onChange={(e) => setCodigo(e.target.value)} />}</Campo>
          <Campo etiqueta="Tipo">{(id) => <select id={id} className="entrada" value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}><option value="producto">Producto</option><option value="extra">Extra</option></select>}</Campo>
          {tipo === "producto" ? <>
            <Campo etiqueta="Producto">{(id) => <select id={id} className="entrada" value={prod} onChange={(e) => { setProd(e.target.value); setTam(""); }}><option value="">Selecciona</option>{cat?.productos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>
            {p && p.variantes.some((v) => v.tamano_id) && <Campo etiqueta="Tamaño">{(id) => <select id={id} className="entrada" value={tam} onChange={(e) => setTam(e.target.value)}><option value="">Selecciona</option>{p.variantes.map((v) => <option key={v.tamano_id ?? ""} value={v.tamano_id ?? ""}>{v.tamano}</option>)}</select>}</Campo>}
          </> : <Campo etiqueta="Extra">{(id) => <select id={id} className="entrada" value={extra} onChange={(e) => setExtra(e.target.value)}><option value="">Selecciona</option>{cat?.extras.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>}</Campo>}
          <Boton variante="primario" exito="Equivalencia guardada." disabled={!codigo || (tipo === "producto" ? !prod : !extra)} onClick={async () => { await api("/api/canales", { accion: "mapeo", canal, codigo_externo: codigo, producto_id: tipo === "producto" ? prod : null, tamano_id: tipo === "producto" ? tam || null : null, extra_id: tipo === "extra" ? extra : null }); setCodigo(""); await recargar(); }}>Guardar equivalencia</Boton>
        </div>
      </Panel>}
    </div>
  );
}

