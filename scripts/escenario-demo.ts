// AHP-004 §9: escenario para la reunión de demostración. Crea, A TRAVÉS DE LA API y con las cuentas ficticias, pedidos en
// todos los estados que recorre el guion (docs/guion-demostracion.md). Solo AGREGA datos: no borra ni reinicia nada.
// No es un mecanismo público: es una herramienta de línea de comandos para quien opera la demostración.
//
//   AHP_ESCENARIO_DEMO=si npx tsx scripts/escenario-demo.ts                       (servidor local, http://localhost:3000)
//   AHP_ESCENARIO_DEMO=si AHP_URL=https://… AHP_CLAVE_DEMO=… npx tsx scripts/escenario-demo.ts   (previsualización: solo con
//   autorización de Dirección; la contraseña de las cuentas demo se pasa por variable de entorno, nunca en el código)
//
// Compuertas: AHP_ESCENARIO_DEMO=si; el servidor debe declararse ambiente de DEMOSTRACIÓN (/api/reportes →
// demostracion:true); las cuentas deben ser las ficticias @demo.alhorno.test. Si cualquiera falla, no hace nada.
import { request, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

const BASE = (process.env.AHP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE);
const CLAVE = process.env.AHP_CLAVE_DEMO ?? (LOCAL ? "PruebaLocal-2026" : "");
const H = { "x-ahp": "1", "content-type": "application/json" };
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);

if (process.env.AHP_ESCENARIO_DEMO !== "si") { console.error("Bloqueado: define AHP_ESCENARIO_DEMO=si para crear el escenario de demostración."); process.exit(2); }
if (!CLAVE) { console.error("Bloqueado: para un servidor remoto define AHP_CLAVE_DEMO (contraseña de las cuentas ficticias)."); process.exit(2); }

async function sesion(cuenta: string) {
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await c.post("/api/sesion", { headers: H, data: { email: `${cuenta}@demo.alhorno.test`, clave: CLAVE } });
  if (!r.ok()) throw new Error(`No se pudo ingresar con la cuenta ficticia «${cuenta}» (${r.status()}).`);
  return c;
}
async function llamar<T = Record<string, unknown>>(c: APIRequestContext, url: string, data?: unknown): Promise<T> {
  const r = data === undefined ? await c.get(url, { headers: H }) : await c.post(url, { headers: H, data });
  const j = await r.json().catch(() => ({}));
  if (!r.ok()) throw new Error(`${url}: ${r.status()} ${JSON.stringify(j)}`);
  return j as T;
}
const paso = (n: string) => console.log(`  ✓ ${n}`);

(async () => {
  const prop = await sesion("propietaria");
  const { demostracion } = await llamar<{ demostracion: boolean }>(prop, "/api/reportes");
  if (!demostracion) throw new Error("Bloqueado: el servidor no está en ambiente de demostración. El escenario nunca se carga en la base del negocio.");
  const caja = await sesion("caja"), cocina = await sesion("cocina");
  console.log(`Escenario de demostración en ${BASE}`);

  const c = await llamar<{ turno: unknown }>(caja, "/api/caja");
  if (!c.turno) { await llamar(caja, "/api/caja", { accion: "abrir", fondo_centavos: 5000 }); paso("Turno de caja abierto con fondo de $50,00"); }
  const cat = await llamar<{ productos: { id: string; codigo: string; usa_masa: boolean; variantes: { tamano_id: string | null }[] }[]; masas: { id: string }[] }>(caja, "/api/catalogo");
  const prod = (cod: string, t = 1, cantidad = 1) => { const p = cat.productos.find((x) => x.codigo === cod); if (!p) throw new Error(`Falta el producto ficticio ${cod}.`);
    return { producto_id: p.id, tamano_id: p.variantes[Math.min(t, p.variantes.length - 1)].tamano_id, masa_id: p.usa_masa ? cat.masas[0].id : null, extras: [], cantidad }; };
  const nuevo = async (d: Record<string, unknown>) => (await llamar<{ id: string }>(caja, "/api/pedidos", d)).id;
  type Det = { pedido: { total_centavos: string; version: number }; items: { id: string; producto_id: string; tamano_id: string | null; masa_id: string | null; cantidad: number; extras: { extra_id: string }[] }[] };
  const detalle = (id: string) => llamar<Det>(caja, `/api/pedidos/${id}`);
  const accion = (x: APIRequestContext, id: string, d: Record<string, unknown>) => llamar(x, `/api/pedidos/${id}/accion`, d);
  const cobrarTodo = async (id: string, metodo: string) => accion(caja, id, { accion: "cobrar", metodo, monto_centavos: Number((await detalle(id)).pedido.total_centavos), recibido_centavos: 10000, clave_idempotencia: randomUUID() });

  // 1-3. Mostrador: ventas cerradas en las tres modalidades presenciales (alimentan panel, reportes y finanzas)
  const cerrados: string[] = [];
  for (const [m, x, metodo] of [["para_llevar", {}, "efectivo"], ["servir", { mesa: "5" }, "tarjeta"], ["retirar", { referencia_retiro: "Cliente demo" }, "efectivo"]] as const) {
    const id = await nuevo({ canal: "mostrador", modalidad: m, items: [prod("PZ-PEPP", 2), prod("BB-GAS500", 0, 2)], ...x });
    await cobrarTodo(id, metodo);
    await accion(cocina, id, { accion: "en_horno" });
    await accion(cocina, id, { accion: "listo" });
    await accion(caja, id, { accion: { para_llevar: "entregar_mostrador", servir: "servir", retirar: "retirar" }[m] });
    cerrados.push(id);
  }
  await accion(caja, cerrados[1], { accion: "factura", comprador: { tipo: "consumidor_final" } }).catch(() => null);
  paso("Tres ventas de mostrador cerradas (para llevar, servir con factura simulada, retirar)");

  // 4. En cocina, con una modificación pendiente de «Enterado» (AHP-004 §3)
  const mod = await nuevo({ canal: "mostrador", modalidad: "servir", mesa: "2", items: [prod("PZ-MARG", 2), prod("PZ-HAWA", 1)], notas: "Mesa con niños: cortar en 8" });
  await cobrarTodo(mod, "efectivo");
  await accion(cocina, mod, { accion: "en_horno" });
  const d = await detalle(mod);
  await accion(caja, mod, { accion: "editar", version: d.pedido.version, motivo: "El cliente agrega una bebida",
    items: [...d.items.map((i) => ({ item_id: i.id, producto_id: i.producto_id, tamano_id: i.tamano_id, masa_id: i.masa_id, extras: i.extras.map((e) => e.extra_id), cantidad: i.cantidad })), prod("BB-GAS500", 0)] });
  paso("Pedido en horno con una modificación que cocina debe confirmar; saldo por cobrar de la bebida");

  // 5. Mostrador recién creado, sin cobrar
  await nuevo({ canal: "mostrador", modalidad: "para_llevar", items: [prod("PZ-VEGE", 1)], nombre_cliente: "Cliente demo" });
  paso("Pedido para llevar pendiente de cobro");

  // 6. WhatsApp: uno esperando verificación bancaria, otro verificado
  await nuevo({ canal: "whatsapp", modalidad: "domicilio", items: [prod("PZ-PEPP", 2)], direccion_entrega: "Calle Ficticia 45 y Demo", referencia_entrega: "Casa blanca" });
  const wa = await nuevo({ canal: "whatsapp", modalidad: "retirar", items: [prod("PZ-MARG", 1)], referencia_retiro: "Cliente demo WA" });
  await accion(caja, wa, { accion: "verificar_transferencia", banco: "Banco Ficticio Uno", referencia: `DEMO${Date.now() % 100000}`, fecha_abono: hoy(), monto_centavos: Number((await detalle(wa)).pedido.total_centavos) });
  paso("WhatsApp: transferencia por verificar y otra verificada por caja");

  // 7. Plataformas simuladas (sin conexión real)
  try {
    await llamar(caja, "/api/canales", { accion: "externo_simular", canal: "pedidosya", pedido: { id_externo: `PY-DEMO-${Date.now()}`, local_externo: "LOCAL-DEMO", tipo_entrega: "delivery", items: [{ codigo: "PY-MARG-M", cantidad: 2 }], total_centavos: 2100, pagado: true } });
    await llamar(caja, "/api/canales", { accion: "externo_simular", canal: "ubereats", pedido: { id_externo: `UE-DEMO-${Date.now()}`, local_externo: "LOCAL-DEMO", tipo_entrega: "pickup", items: [{ codigo: "UE-sin-mapear", cantidad: 1 }], total_centavos: 1200, pagado: true } });
    paso("PedidosYa por aceptar y Uber Eats con producto sin mapear (simulador)");
  } catch (e) {
    // los simuladores pueden estar apagados en este servidor (lo correcto fuera del equipo local): se omite el paso
    if (!/\b403\b/.test((e as Error).message)) throw e;
    console.log("  · Plataformas omitidas: los simuladores están desactivados en este servidor.");
  }

  // 8. Devolución parcial de una venta cerrada, con reembolso en efectivo (AHP-004 §4)
  type Dev = { devolvible: { item_id: string; descripcion: string; cantidad: number; neto_centavos: number; disponible: number }[] | null };
  const dv = await llamar<Dev>(prop, `/api/pedidos/${cerrados[0]}`);
  const bebida = (dv.devolvible ?? []).find((l) => l.cantidad === 2 && l.disponible >= 2); // la línea de 2 bebidas de la venta
  if (!bebida) throw new Error("No se encontró la bebida de la venta de ejemplo.");
  const valor = Math.floor(bebida.neto_centavos / bebida.cantidad); // una unidad, a su valor neto pagado
  await llamar(prop, "/api/sesion", { accion: "reautenticar", clave: CLAVE });
  await accion(prop, cerrados[0], { accion: "devolucion", lineas: [{ item_id: bebida.item_id, cantidad: 1 }], motivo: "Bebida entregada sin gas (escenario demo)", destino_insumos: "merma",
    reembolso: { metodo: "efectivo", monto_centavos: valor }, clave_idempotencia: randomUUID() });
  paso(`Devolución parcial de una bebida con reembolso en efectivo de $${(valor / 100).toFixed(2).replace(".", ",")}`);

  // 9. Gasto del día
  await llamar(prop, "/api/finanzas", { accion: "gasto", fecha: hoy(), categoria: "servicios", descripcion: "Gas del horno (ficticio)", monto_centavos: 4500, metodo: "transferencia" }).catch(() => null);
  paso("Gasto ficticio registrado");

  for (const x of [caja, cocina, prop]) await x.dispose();
  console.log("Listo. Sigue docs/guion-demostracion.md. El turno de caja queda abierto para cerrarlo con arqueo durante la reunión.");
})().catch((e) => { console.error(e.message); process.exit(1); });
