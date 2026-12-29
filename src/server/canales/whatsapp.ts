// Bot de WhatsApp: ÚNICO bot propio. Conversación guiada por números (menú, tamaño, masa, extras, modalidad,
// dirección, confirmación). Precios, disponibilidad y total vienen del servidor; crea el pedido con reserva de
// insumos y entrega instrucciones de transferencia configuradas por la propietaria y el enlace privado del Tracker.
// NUNCA confirma pagos: ante un comprobante solo avisa a caja. Mensajes salientes quedan en la bandeja local
// (enviado_real=false, restricción en la base) hasta que Presidencia autorice WhatsApp Business Platform.
import { createHmac, timingSafeEqual } from "node:crypto";
import { q, q1, transaccion, type Tx } from "../db";
import { ErrorDominio } from "../errores";
import { leerConfig, transferenciaConfigurada } from "../config";
import { crearPedido, ETIQUETA_MODALIDAD, cotizar } from "../pedidos";
import { avisoTransferencia } from "../caja";
import { existenciasLibres, unidadesPosibles } from "../inventario";
import { formulaUnidad, type Modalidad } from "../recetas";
import { BOT_WHATSAPP } from "../seguridad/permisos";

type Linea = { producto_id: string; nombre: string; tamano_id: string | null; masa_id: string | null; extras: string[]; cantidad: number };
type Estado = {
  paso: "inicio" | "producto" | "tamano" | "masa" | "extras" | "mas" | "modalidad" | "direccion" | "confirmar" | "esperando_pago";
  carrito: Linea[]; actual?: Partial<Linea> & { usa_masa?: boolean; admite_extras?: boolean }; opciones?: string[]; modalidad?: Modalidad; direccion?: string; pedido_id?: string; tracker?: string;
};

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const PIE = "\n\nEscribe *menu* para empezar de nuevo o *asesor* para hablar con una persona.";

export function validarFirmaMeta(cuerpo: string, firma: string | null, secreto: string) {
  if (!firma?.startsWith("sha256=") || !secreto) return false;
  const esperado = Buffer.from(createHmac("sha256", secreto).update(cuerpo).digest("hex"));
  const recibido = Buffer.from(firma.slice(7));
  return esperado.length === recibido.length && timingSafeEqual(esperado, recibido);
}

async function menuDisponible(tx: Tx) {
  const prods = await q<{ id: string; nombre: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean; categoria: string }>(
    "select p.id, p.nombre, p.usa_tamano, p.usa_masa, p.admite_extras, c.nombre categoria from productos p join categorias c on c.id=p.categoria_id where p.activo and p.ingredientes_incluidos = 0 order by c.orden, p.orden", [], tx);
  const libres = await existenciasLibres(tx);
  const masa = await q1<{ id: string }>("select id from masas where activa order by codigo limit 1", [], tx);
  const out = [];
  for (const p of prods) {
    const tam = p.usa_tamano ? await q1<{ id: string }>("select t.id from tamanos t join precios pr on pr.tamano_id=t.id and pr.producto_id=$1 order by t.orden limit 1", [p.id], tx) : null;
    const f = await formulaUnidad(tx, { producto_id: p.id, tamano_id: tam?.id ?? null, masa_id: p.usa_masa ? masa?.id ?? null : null, extras: [], modalidad: "retirar" });
    if (f.faltantes.length || unidadesPosibles(f.consumo, libres) < 1) continue;
    out.push(p);
  }
  return out;
}

async function guardar(tx: Tx, tel: string, e: Estado) {
  await q(`insert into conversaciones_whatsapp(telefono, estado) values ($1,$2) on conflict (telefono) do update set estado=excluded.estado, actualizado_en=now()`, [tel, JSON.stringify(e)], tx);
}

/** Procesa un mensaje entrante (real o del simulador) y devuelve las respuestas, que quedan en la bandeja local. */
export async function procesarMensaje(telefono: string, texto: string, opciones: { imagen?: boolean; idMensaje?: string; simulado: boolean }) {
  if (!/^\+?\d{8,15}$/.test(telefono)) throw new ErrorDominio("VALIDACION", "Teléfono no válido.");
  const t = (texto ?? "").trim().slice(0, 500);
  return transaccion(async (tx) => {
    if (opciones.idMensaje) {
      const nuevo = await q1<{ id: string }>("insert into eventos_entrantes(canal, id_evento, firma_valida, simulado, tipo, payload) values ('whatsapp',$1,true,$2,'mensaje',$3) on conflict do nothing returning id",
        [opciones.idMensaje, opciones.simulado, JSON.stringify({ telefono: telefono.slice(0, 4) + "…", largo: t.length })], tx);
      if (!nuevo) return { respuestas: [], duplicado: true };
    }
    await q("insert into mensajes_whatsapp(telefono, direccion, texto) values ($1,'entrante',$2)", [telefono, opciones.imagen ? `[imagen] ${t}` : t], tx);
    const conv = await q1<{ estado: Estado; derivada_a_humano: boolean }>("select estado, derivada_a_humano from conversaciones_whatsapp where telefono=$1 for update", [telefono], tx);
    let e: Estado = conv?.estado ?? { paso: "inicio", carrito: [] };
    const respuestas: string[] = [];
    const responder = (m: string) => respuestas.push(m);
    const low = t.toLowerCase();

    if (/^(asesor|humano|persona|ayuda)$/.test(low)) {
      await q(`insert into conversaciones_whatsapp(telefono, estado, derivada_a_humano, motivo_derivacion) values ($1,$2,true,'Solicitado por el cliente')
               on conflict (telefono) do update set derivada_a_humano=true, motivo_derivacion='Solicitado por el cliente', actualizado_en=now()`, [telefono, JSON.stringify(e)], tx);
      responder("Te comunico con una persona del equipo. En breve te responden por este chat.");
      return finalizar();
    }
    if (conv?.derivada_a_humano && !/^(menu|hola)$/.test(low)) { return finalizar(); } // la atiende una persona desde la bandeja
    if (conv?.derivada_a_humano) await q("update conversaciones_whatsapp set derivada_a_humano=false where telefono=$1", [telefono], tx);

    if (e.paso === "esperando_pago" && e.pedido_id && !/^(menu|hola|estado)$/.test(low)) {
      if (opciones.imagen || /[a-z0-9]{4,}/i.test(t)) {
        await avisoTransferencia(tx, BOT_WHATSAPP, e.pedido_id, Boolean(opciones.imagen));
        responder("¡Gracias! Caja verificará el abono directamente en el banco (la imagen no confirma el pago por sí sola). Cuando se confirme empezamos a preparar tu pedido y lo verás en tu enlace de seguimiento.");
      } else responder("Estamos esperando tu transferencia. Envíanos el número de referencia cuando la hagas.");
      return finalizar();
    }
    if (low === "estado") {
      const p = e.pedido_id ? await q1<{ numero: number; estado: string }>("select numero, estado from pedidos where id=$1", [e.pedido_id], tx) : null;
      responder(p ? `Tu pedido #${p.numero} está: ${p.estado.replace(/_/g, " ")}. Revisa el detalle en tu enlace de seguimiento.` : "No encuentro un pedido reciente desde este número.");
      return finalizar();
    }
    if (e.paso === "inicio" || /^(menu|hola|buenas|inicio)/.test(low)) {
      e = { paso: "producto", carrito: e.paso === "esperando_pago" ? [] : [], pedido_id: e.pedido_id };
      const menu = await menuDisponible(tx);
      if (!menu.length) { responder("Por ahora no tenemos productos disponibles. Intenta más tarde."); e.paso = "inicio"; return finalizar(); }
      e.opciones = menu.map((m) => m.id);
      const cfg = await leerConfig(tx);
      responder(`¡Hola! Soy el asistente de ${cfg.nombre_comercial}. Elige un producto escribiendo su número:\n${menu.map((m, i) => `${i + 1}. ${m.nombre}`).join("\n")}${PIE}`);
      return finalizar();
    }

    const n = Number.parseInt(t, 10);
    const elegir = (): string | null => (Number.isInteger(n) && e.opciones && n >= 1 && n <= e.opciones.length ? e.opciones[n - 1] : null);

    switch (e.paso) {
      case "producto": {
        const id = elegir();
        if (!id) { responder("Escribe el número del producto de la lista."); break; }
        const p = await q1<{ id: string; nombre: string; usa_tamano: boolean; usa_masa: boolean; admite_extras: boolean }>("select * from productos where id=$1 and activo", [id], tx);
        if (!p) { responder("Ese producto ya no está disponible. Escribe *menu*."); break; }
        e.actual = { producto_id: p.id, nombre: p.nombre, extras: [], cantidad: 1, usa_masa: p.usa_masa, admite_extras: p.admite_extras, tamano_id: null, masa_id: null };
        if (p.usa_tamano) {
          const t2 = await q<{ id: string; nombre: string; precio_centavos: string }>("select t.id, t.nombre, pr.precio_centavos from tamanos t join precios pr on pr.tamano_id=t.id and pr.producto_id=$1 order by t.orden", [p.id], tx);
          e.opciones = t2.map((x) => x.id); e.paso = "tamano";
          responder(`${p.nombre}: elige el tamaño\n${t2.map((x, i) => `${i + 1}. ${x.nombre} — ${usd(Number(x.precio_centavos))}`).join("\n")}`);
        } else { e.carrito.push(e.actual as Linea); e.actual = undefined; await preguntarMas(); }
        break;
      }
      case "tamano": {
        const id = elegir();
        if (!id) { responder("Escribe el número del tamaño."); break; }
        e.actual!.tamano_id = id;
        if (e.actual!.usa_masa) {
          const ms = await q<{ id: string; nombre: string }>("select id, nombre from masas where activa order by codigo", [], tx);
          if (ms.length > 1) { e.opciones = ms.map((m) => m.id); e.paso = "masa"; responder(`Elige la masa:\n${ms.map((m, i) => `${i + 1}. ${m.nombre}`).join("\n")}`); break; }
          e.actual!.masa_id = ms[0]?.id ?? null;
        }
        await preguntarExtras();
        break;
      }
      case "masa": {
        const id = elegir();
        if (!id) { responder("Escribe el número de la masa."); break; }
        e.actual!.masa_id = id;
        await preguntarExtras();
        break;
      }
      case "extras": {
        if (t !== "0") {
          const nums = t.split(/[\s,]+/).map((x) => Number.parseInt(x, 10));
          if (!nums.every((x) => Number.isInteger(x) && x >= 1 && x <= (e.opciones?.length ?? 0))) { responder("Escribe los números de los extras separados por coma, o 0 para ninguno."); break; }
          e.actual!.extras = [...new Set(nums.map((x) => e.opciones![x - 1]))];
        }
        e.carrito.push(e.actual as Linea); e.actual = undefined;
        await preguntarMas();
        break;
      }
      case "mas": {
        if (n === 1) { const menu = await menuDisponible(tx); e.opciones = menu.map((m) => m.id); e.paso = "producto"; responder(`Elige otro producto:\n${menu.map((m, i) => `${i + 1}. ${m.nombre}`).join("\n")}`); }
        else if (n === 2) { e.paso = "modalidad"; responder("¿Cómo lo quieres?\n1. Para retirar en el local\n2. A domicilio"); }
        else responder("Escribe 1 para agregar algo más o 2 para terminar.");
        break;
      }
      case "modalidad": {
        if (n === 1) { e.modalidad = "retirar"; await resumen(); }
        else if (n === 2) { e.modalidad = "domicilio"; e.paso = "direccion"; responder("Escribe la dirección de entrega con una referencia (calle, número, sector)."); }
        else responder("Escribe 1 (retirar) o 2 (domicilio).");
        break;
      }
      case "direccion": {
        if (t.length < 8) { responder("La dirección es muy corta: incluye calle, número y una referencia."); break; }
        e.direccion = t.slice(0, 300);
        await resumen();
        break;
      }
      case "confirmar": {
        if (n === 2) { e = { paso: "inicio", carrito: [] }; responder("Pedido descartado. Escribe *menu* cuando quieras pedir."); break; }
        if (n !== 1) { responder("Escribe 1 para confirmar o 2 para cancelar."); break; }
        try {
          await tx.query("savepoint crear");
          const r = await crearPedido(tx, BOT_WHATSAPP, {
            canal: "whatsapp", modalidad: e.modalidad!, direccion_entrega: e.direccion ?? null, nombre_cliente: `WhatsApp …${telefono.slice(-4)}`,
            cliente_id: (await q1<{ id: string }>("select id from clientes where telefono=$1", [telefono], tx))?.id ?? null,
            items: e.carrito.map((l) => ({ producto_id: l.producto_id, tamano_id: l.tamano_id, masa_id: l.masa_id, extras: l.extras, cantidad: l.cantidad })),
            clave_idempotencia: opciones.idMensaje ? `wa:${opciones.idMensaje}` : null,
          });
          await tx.query("release savepoint crear");
          const p = await q1<{ numero: number; total_centavos: string }>("select numero, total_centavos from pedidos where id=$1", [r.id], tx);
          await q("update mensajes_whatsapp set pedido_id=$2 where telefono=$1 and pedido_id is null", [telefono, r.id], tx);
          const cfg = await leerConfig(tx);
          const tr = cfg.transferencia;
          const instr = transferenciaConfigurada(cfg)
            ? `Transfiere *${usd(Number(p!.total_centavos))}* a:\n${tr.banco} · ${tr.tipo_cuenta} ${tr.numero}\nTitular: ${tr.titular} (${tr.identificacion})\n${tr.instrucciones}`
            : "Las instrucciones de transferencia aún no están configuradas: un asesor te escribirá.";
          e = { paso: "esperando_pago", carrito: [], pedido_id: r.id, tracker: r.tracker_token ?? undefined };
          responder(`Pedido #${p!.numero} registrado. Reservamos tus ingredientes por ${cfg.reserva_minutos} minutos.\n\n${instr}\n\nCuando transfieras, envíanos el número de referencia. Preparamos tu pedido cuando caja verifique el abono en el banco.\n\nSigue tu pedido aquí: ${urlTracker(r.tracker_token!)}`);
        } catch (err) {
          await tx.query("rollback to savepoint crear");
          if (!(err instanceof ErrorDominio)) throw err;
          responder(`No pudimos registrar el pedido: ${err.message} Escribe *menu* para elegir otra opción o *asesor*.`);
          e = { paso: "inicio", carrito: [] };
        }
        break;
      }
      default: responder(`No entendí tu mensaje.${PIE}`);
    }
    return finalizar();

    async function preguntarExtras() {
      if (!e.actual!.admite_extras) { e.carrito.push(e.actual as Linea); e.actual = undefined; return preguntarMas(); }
      const ex = await q<{ id: string; nombre: string; precio_centavos: string }>("select e.id, e.nombre, ep.precio_centavos from extras e join extra_precios ep on ep.extra_id=e.id and ep.tamano_id=$1 where e.activo order by e.codigo", [e.actual!.tamano_id], tx);
      e.opciones = ex.map((x) => x.id); e.paso = "extras";
      responder(`¿Extras? Escribe los números separados por coma o 0 para ninguno:\n${ex.map((x, i) => `${i + 1}. ${x.nombre} +${usd(Number(x.precio_centavos))}`).join("\n")}`);
    }
    async function preguntarMas() { e.paso = "mas"; responder("¿Deseas agregar algo más?\n1. Sí\n2. No, continuar"); }
    async function resumen() {
      try {
        const lineas = await cotizar(tx, e.carrito.map((l) => ({ producto_id: l.producto_id, tamano_id: l.tamano_id, masa_id: l.masa_id, extras: l.extras, cantidad: l.cantidad })), e.modalidad!);
        const cfg = await leerConfig(tx);
        const envio = e.modalidad === "domicilio" ? cfg.envio_centavos : 0;
        const total = lineas.reduce((s, l) => s + l.total_centavos, 0) + envio;
        e.paso = "confirmar";
        responder(`Resumen (${ETIQUETA_MODALIDAD[e.modalidad!]}):\n${lineas.map((l) => `• ${l.cantidad} × ${l.descripcion}${l.extras.length ? ` (+${l.extras.map((x) => x.nombre).join(", ")})` : ""} — ${usd(l.total_centavos)}`).join("\n")}${envio ? `\n• Envío — ${usd(envio)}` : ""}${e.direccion ? `\nEntrega: ${e.direccion}` : ""}\n*Total: ${usd(total)}* (IVA incluido)\n\n1. Confirmar pedido\n2. Cancelar`);
      } catch (err) {
        if (!(err instanceof ErrorDominio)) throw err;
        responder(`${err.message} Escribe *menu* para empezar de nuevo.`); e = { paso: "inicio", carrito: [] };
      }
    }
    async function finalizar() {
      await guardar(tx, telefono, e);
      for (const r of respuestas) await q("insert into mensajes_whatsapp(telefono, direccion, texto, pedido_id) values ($1,'saliente',$2,$3)", [telefono, r, e.pedido_id ?? null], tx);
      return { respuestas, duplicado: false };
    }
  });
}

export function urlTracker(token: string) {
  const base = process.env.AHP_URL_PUBLICA ?? "http://localhost:3000";
  return `${base}/t/${token}`;
}

/** Mensaje escrito por una persona del equipo desde la bandeja (queda en la bandeja local, sin envío real). */
export async function responderHumano(telefono: string, texto: string, usuarioNombre: string) {
  if (!texto.trim()) throw new ErrorDominio("VALIDACION", "Mensaje vacío.");
  await q("insert into mensajes_whatsapp(telefono, direccion, texto) values ($1,'saliente',$2)", [telefono, `${texto.trim().slice(0, 1000)}\n— ${usuarioNombre}`]);
}
