"use client";
// Punto de venta: pensado para tableta con una mano. Precios, descuentos, disponibilidad y total los calcula el
// servidor; aquí solo se arma la orden. Cada pedido lleva una clave de idempotencia: un doble toque no duplica.
import { useMemo, useState } from "react";
import { api, useDatos, claveUnica } from "@/lib/cliente";
import { MODALIDAD, usd } from "@/lib/etiquetas";
import { Boton, Campo, Cargando, Dialogo, ErrorCarga, Insignia, Nota, useAvisos } from "@/components/ui";
import { DetallePedido } from "@/components/pedido";

type Variante = { tamano_id: string | null; tamano: string; precio_centavos: number; disponibles: number; formula_pendiente: boolean };
type Producto = { id: string; nombre: string; descripcion: string; categoria: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean; activo: boolean; variantes: Variante[]; disponible: boolean };
type Catalogo = { productos: Producto[]; masas: { id: string; nombre: string; activa: boolean }[]; extras: { id: string; nombre: string; activo: boolean; precios: { tamano_id: string; precio_centavos: number }[] }[]; categorias: { id: string; nombre: string }[] };
type Linea = { clave: string; producto: Producto; variante: Variante; masa_id: string | null; masa: string | null; extras: { id: string; nombre: string; precio: number }[]; cantidad: number; notas: string };

const MODALIDADES = ["para_llevar", "servir", "retirar", "domicilio"] as const;

export function Pos() {
  const { datos, error, recargar } = useDatos<Catalogo>("/api/catalogo", { vivo: true, intervalo: 60000 });
  const avisar = useAvisos();
  const [categoria, setCategoria] = useState<string | null>(null);
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [canal, setCanal] = useState<"mostrador" | "whatsapp">("mostrador");
  const [modalidad, setModalidad] = useState<(typeof MODALIDADES)[number]>("para_llevar");
  const [mesa, setMesa] = useState(""), [nombre, setNombre] = useState(""), [direccion, setDireccion] = useState(""), [referencia, setReferencia] = useState(""), [horaPactada, setHora] = useState(""), [notas, setNotas] = useState(""), [cupon, setCupon] = useState("");
  const [clave, setClave] = useState(claveUnica);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [carritoMovil, setCarritoMovil] = useState(false);

  const categorias = useMemo(() => [...new Set((datos?.productos ?? []).filter((p) => p.activo).map((p) => p.categoria))], [datos]);
  const cat = categoria ?? categorias[0];
  const estimado = lineas.reduce((s, l) => s + l.cantidad * (l.variante.precio_centavos + l.extras.reduce((a, e) => a + e.precio, 0)), 0);
  const unidades = lineas.reduce((s, l) => s + l.cantidad, 0);
  const modalidadesValidas = canal === "whatsapp" ? (["retirar", "domicilio"] as const) : MODALIDADES;

  const limpiar = () => { setLineas([]); setMesa(""); setNombre(""); setDireccion(""); setReferencia(""); setHora(""); setNotas(""); setCupon(""); setClave(claveUnica()); };
  const crear = async () => {
    const hoy = new Date();
    const r = await api<{ id: string; numero: number; duplicado: boolean; advertencias: string[]; tracker_token: string | null }>("/api/pedidos", {
      canal, modalidad, nombre_cliente: nombre || null, mesa: modalidad === "servir" ? mesa : null, direccion_entrega: modalidad === "domicilio" ? direccion : null,
      referencia_entrega: modalidad === "domicilio" ? referencia : null, referencia_retiro: modalidad === "retirar" ? (referencia || nombre) : null,
      hora_pactada: modalidad === "retirar" && horaPactada ? new Date(`${hoy.toISOString().slice(0, 10)}T${horaPactada}:00-05:00`).toISOString() : null,
      notas, promocion_codigo: cupon || null, clave_idempotencia: clave,
      items: lineas.map((l) => ({ producto_id: l.producto.id, tamano_id: l.variante.tamano_id, masa_id: l.masa_id, extras: l.extras.map((e) => e.id), cantidad: l.cantidad, notas: l.notas })),
    });
    r.advertencias?.forEach((a) => avisar(a, "error"));
    avisar(canal === "mostrador" ? `Pedido #${r.numero} creado y enviado a cocina.` : `Pedido #${r.numero} creado: queda esperando la transferencia.`);
    limpiar(); setCarritoMovil(false); setAbierto(r.id); void recargar();
  };

  if (error && !datos) return <ErrorCarga error={error} reintentar={recargar} />;
  if (!datos) return <Cargando />;

  const carrito = (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Canal" className="grid grid-cols-2 gap-2">
        {(["mostrador", "whatsapp"] as const).map((c) => <button key={c} role="radio" aria-checked={canal === c} onClick={() => { setCanal(c); if (c === "whatsapp" && !["retirar", "domicilio"].includes(modalidad)) setModalidad("retirar"); }}
          className={`min-h-11 rounded-lg border font-semibold ${canal === c ? "bg-carbon text-papel border-carbon" : "bg-papel border-linea"}`}>{c === "mostrador" ? "Mostrador" : "WhatsApp (manual)"}</button>)}
      </div>
      <div role="radiogroup" aria-label="Modalidad" className="grid grid-cols-2 gap-2">
        {MODALIDADES.map((m) => <button key={m} role="radio" aria-checked={modalidad === m} disabled={!(modalidadesValidas as readonly string[]).includes(m)} onClick={() => setModalidad(m)}
          className={`min-h-11 rounded-lg border font-semibold disabled:opacity-35 ${modalidad === m ? "bg-ambar-claro border-ambar text-[#6a430a]" : "bg-papel border-linea"}`}>{MODALIDAD[m]}</button>)}
      </div>
      {canal === "whatsapp" && <Nota>El pedido queda esperando la transferencia; la comanda sale cuando caja verifique el abono en el banco.</Nota>}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Cliente" className={modalidad === "servir" ? "" : "col-span-2"}>{(id) => <input id={id} className="entrada" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre (opcional)" />}</Campo>
        {modalidad === "servir" && <Campo etiqueta="Mesa">{(id) => <input id={id} className="entrada" value={mesa} onChange={(e) => setMesa(e.target.value)} />}</Campo>}
        {modalidad === "retirar" && <><Campo etiqueta="Quién retira">{(id) => <input id={id} className="entrada" value={referencia} onChange={(e) => setReferencia(e.target.value)} />}</Campo>
          <Campo etiqueta="Hora de retiro">{(id) => <input id={id} type="time" className="entrada" value={horaPactada} onChange={(e) => setHora(e.target.value)} />}</Campo></>}
        {modalidad === "domicilio" && <><Campo etiqueta="Dirección" className="col-span-2">{(id) => <input id={id} className="entrada" value={direccion} onChange={(e) => setDireccion(e.target.value)} />}</Campo>
          <Campo etiqueta="Referencia" className="col-span-2">{(id) => <input id={id} className="entrada" value={referencia} onChange={(e) => setReferencia(e.target.value)} />}</Campo></>}
      </div>
      <div className="ticket p-4 pt-5">
        {lineas.length === 0 ? <p className="text-oregano text-center py-6">Toca una pizza para empezar el pedido.</p> : (
          <ul className="flex flex-col divide-y divide-harina-2">
            {lineas.map((l) => (
              <li key={l.clave} className="py-2">
                <div className="flex justify-between gap-2"><span className="font-semibold">{l.producto.nombre}{l.producto.usa_tamano ? ` ${l.variante.tamano.toLowerCase()}` : ""}</span>
                  <span className="num">{usd(l.cantidad * (l.variante.precio_centavos + l.extras.reduce((a, e) => a + e.precio, 0)))}</span></div>
                {(l.masa || l.extras.length > 0 || l.notas) && <p className="text-[13px] text-carbon-2">{[l.masa, ...l.extras.map((e) => `+ ${e.nombre}`), l.notas && `“${l.notas}”`].filter(Boolean).join(" · ")}</p>}
                <div className="flex items-center gap-2 mt-1">
                  <button aria-label={`Quitar una ${l.producto.nombre}`} className="size-10 rounded-lg border border-linea text-lg" onClick={() => setLineas((ls) => ls.flatMap((x) => x.clave !== l.clave ? [x] : x.cantidad > 1 ? [{ ...x, cantidad: x.cantidad - 1 }] : []))}>−</button>
                  <span className="num w-6 text-center font-bold" aria-live="polite">{l.cantidad}</span>
                  <button aria-label={`Agregar una ${l.producto.nombre}`} className="size-10 rounded-lg border border-linea text-lg" onClick={() => setLineas((ls) => ls.map((x) => x.clave === l.clave ? { ...x, cantidad: Math.min(50, x.cantidad + 1) } : x))}>+</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t-2 border-dashed border-linea mt-2 pt-3 flex justify-between items-baseline">
          <span className="text-oregano">Total estimado</span><span className="condensada text-3xl font-bold num">{usd(estimado)}</span>
        </div>
        <p className="text-[13px] text-oregano">El total final (cupones y envío) lo confirma el sistema al crear el pedido.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Cupón">{(id) => <input id={id} className="entrada uppercase" value={cupon} onChange={(e) => setCupon(e.target.value.toUpperCase())} />}</Campo>
        <Campo etiqueta="Nota para cocina">{(id) => <input id={id} className="entrada" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={300} />}</Campo>
      </div>
      <Boton variante="primario" grande disabled={!lineas.length} onClick={crear}>{canal === "mostrador" ? "Crear pedido y enviar a cocina" : "Crear pedido por WhatsApp"}</Boton>
      {lineas.length > 0 && <Boton variante="fantasma" onClick={limpiar}>Vaciar pedido</Boton>}
    </div>
  );

  return (
    <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-6">
      <div>
        <h1 className="condensada text-3xl font-bold mb-4">Vender</h1>
        <div role="tablist" aria-label="Categorías" className="flex gap-2 overflow-x-auto pb-2 mb-3">
          {categorias.map((c) => <button key={c} role="tab" aria-selected={cat === c} onClick={() => setCategoria(c)} className={`min-h-11 px-4 rounded-full font-semibold whitespace-nowrap border ${cat === c ? "bg-albahaca text-white border-albahaca" : "bg-papel border-linea"}`}>{c}</button>)}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {datos.productos.filter((p) => p.activo && p.categoria === cat).map((p) => {
            const desde = Math.min(...p.variantes.map((v) => v.precio_centavos));
            const pendiente = p.variantes.every((v) => v.formula_pendiente);
            const quedan = Math.max(0, ...p.variantes.map((v) => v.disponibles));
            return (
              <button key={p.id} disabled={!p.disponible} onClick={() => setEligiendo(p)}
                className="text-left rounded-xl border border-linea bg-papel p-3 min-h-28 flex flex-col justify-between hover:border-albahaca disabled:opacity-55 disabled:hover:border-linea">
                <span className="font-semibold text-[16px] leading-tight">{p.nombre}</span>
                <span className="flex items-end justify-between gap-2 mt-2">
                  <span className="num font-bold">{p.variantes.length > 1 ? "desde " : ""}{usd(desde)}</span>
                  {pendiente ? <Insignia tono="pomodoro">Sin receta</Insignia> : !p.disponible ? <Insignia tono="pomodoro">Agotado</Insignia> : quedan <= 5 ? <Insignia tono="brasa">Quedan {quedan}</Insignia> : null}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-[13px] text-oregano mt-4">Menú y precios de demostración: no son los del negocio.</p>
      </div>
      <aside className="hidden lg:block sticky top-6 self-start max-h-[calc(100dvh-3rem)] overflow-y-auto pr-1">{carrito}</aside>
      <div className="lg:hidden fixed bottom-14 md:bottom-0 inset-x-0 md:left-56 z-10 p-3 bg-harina/95 border-t border-linea">
        <Boton variante="primario" grande className="w-full" onClick={() => setCarritoMovil(true)}>Ver pedido · {unidades} {unidades === 1 ? "producto" : "productos"} · {usd(estimado)}</Boton>
      </div>
      <Dialogo abierto={carritoMovil} alCerrar={() => setCarritoMovil(false)} titulo="Pedido">{carrito}</Dialogo>
      {eligiendo && <Configurador producto={eligiendo} catalogo={datos} alCerrar={() => setEligiendo(null)} alAgregar={(l) => { setLineas((ls) => [...ls, l]); setEligiendo(null); }} />}
      <DetallePedido id={abierto} alCerrar={() => setAbierto(null)} />
    </div>
  );
}

function Configurador({ producto: p, catalogo, alCerrar, alAgregar }: { producto: Producto; catalogo: Catalogo; alCerrar: () => void; alAgregar: (l: Linea) => void }) {
  const variantes = p.variantes;
  const [v, setV] = useState<Variante>(variantes.find((x) => x.disponibles > 0) ?? variantes[0]);
  const masas = catalogo.masas.filter((m) => m.activa);
  const [masa, setMasa] = useState(masas[0]?.id ?? null);
  const [extras, setExtras] = useState<string[]>([]);
  const [cantidad, setCantidad] = useState(1);
  const [notas, setNotas] = useState("");
  const extrasDisp = catalogo.extras.filter((e) => e.activo && e.precios.some((x) => x.tamano_id === v.tamano_id));
  const precioExtra = (id: string) => catalogo.extras.find((e) => e.id === id)?.precios.find((x) => x.tamano_id === v.tamano_id)?.precio_centavos ?? 0;
  const total = cantidad * (v.precio_centavos + extras.reduce((s, e) => s + precioExtra(e), 0));
  return (
    <Dialogo abierto alCerrar={alCerrar} titulo={p.nombre}>
      {p.descripcion && <p className="text-oregano -mt-2 mb-4">{p.descripcion}</p>}
      {p.usa_tamano && <fieldset className="mb-4"><legend className="font-semibold mb-2">Tamaño</legend>
        <div className="grid grid-cols-3 gap-2">{variantes.map((x) => (
          <button key={x.tamano_id} aria-pressed={v === x} disabled={x.disponibles < 1} onClick={() => { setV(x); setExtras([]); }}
            className={`rounded-lg border p-2 text-left disabled:opacity-40 ${v === x ? "border-albahaca bg-albahaca-claro" : "border-linea"}`}>
            <span className="block font-semibold">{x.tamano}</span><span className="num">{usd(x.precio_centavos)}</span>
            <span className="block text-[12px] text-oregano">{x.formula_pendiente ? "Sin receta" : x.disponibles < 1 ? "Agotado" : `Alcanza para ${x.disponibles}`}</span>
          </button>))}</div></fieldset>}
      {p.usa_masa && masas.length > 1 && <fieldset className="mb-4"><legend className="font-semibold mb-2">Masa</legend>
        <div className="flex gap-2">{masas.map((m) => <button key={m.id} aria-pressed={masa === m.id} onClick={() => setMasa(m.id)} className={`min-h-11 px-4 rounded-lg border ${masa === m.id ? "border-albahaca bg-albahaca-claro font-semibold" : "border-linea"}`}>{m.nombre}</button>)}</div></fieldset>}
      {p.admite_extras && extrasDisp.length > 0 && <fieldset className="mb-4"><legend className="font-semibold mb-2">Extras</legend>
        <div className="flex flex-wrap gap-2">{extrasDisp.map((e) => { const on = extras.includes(e.id); return (
          <button key={e.id} aria-pressed={on} onClick={() => setExtras((x) => on ? x.filter((y) => y !== e.id) : [...x, e.id])} className={`min-h-11 px-3 rounded-lg border ${on ? "border-brasa bg-brasa-claro font-semibold" : "border-linea"}`}>{e.nombre} <span className="num">+{usd(precioExtra(e.id))}</span></button>); })}</div></fieldset>}
      <Campo etiqueta="Indicación para cocina" className="mb-4">{(id) => <input id={id} className="entrada" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={200} placeholder="Ej.: bien cocida, sin orégano" />}</Campo>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><button aria-label="Menos" className="size-11 rounded-lg border border-linea text-xl" onClick={() => setCantidad((c) => Math.max(1, c - 1))}>−</button>
          <span className="num text-xl font-bold w-8 text-center">{cantidad}</span><button aria-label="Más" className="size-11 rounded-lg border border-linea text-xl" onClick={() => setCantidad((c) => Math.min(50, c + 1))}>+</button></div>
        <Boton variante="primario" grande disabled={v.disponibles < 1} onClick={() => alAgregar({ clave: claveUnica(), producto: p, variante: v, masa_id: p.usa_masa ? masa : null, masa: p.usa_masa && masas.length > 1 ? masas.find((m) => m.id === masa)?.nombre ?? null : null,
          extras: extras.map((id) => ({ id, nombre: catalogo.extras.find((e) => e.id === id)!.nombre, precio: precioExtra(id) })), cantidad, notas })}>Agregar · {usd(total)}</Boton>
      </div>
    </Dialogo>
  );
}
