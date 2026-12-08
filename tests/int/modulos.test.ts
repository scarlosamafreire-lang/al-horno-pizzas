// Integración PostgreSQL de los módulos de negocio: recetas versionadas, compras con lotes, liquidación de plataformas,
// conciliación bancaria, bot de WhatsApp, sesiones y permisos.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido, avanzarCocina, cerrarPedido, aceptarExterno } from "@/server/pedidos";
import { abrirTurno, verificarTransferencia } from "@/server/caja";
import { crearVersion, aprobarVersion, formulaUnidad } from "@/server/recetas";
import { guardarProveedor, crearCompra, recibirCompra } from "@/server/compras";
import { crearLiquidacion, registrarPagoLiquidacion, importarExtracto, pendientesConciliacion } from "@/server/finanzas";
import { procesarMensaje } from "@/server/canales/whatsapp";
import { recibirPedidoExterno, cancelacionExterna } from "@/server/canales/marketplaces";
import { iniciarSesion, validarSesion, cerrarSesion } from "@/server/seguridad/sesiones";
import { actualizarUsuario } from "@/server/usuarios";
import { CLAVE_DEMO } from "../../scripts/semilla";
import { BOT_WHATSAPP, type Actor } from "@/server/seguridad/permisos";
import { ErrorDominio } from "@/server/errores";

let S: Awaited<ReturnType<typeof prepararBase>>;
let prop: Actor, admin: Actor, caja: Actor, cocina: Actor, despacho: Actor, consulta: Actor;
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const espera = async (p: Promise<unknown>, codigo: string) => { try { await p; } catch (e) { expect(e).toBeInstanceOf(ErrorDominio); expect((e as ErrorDominio).codigo).toBe(codigo); return; } throw new Error(`se esperaba error ${codigo}`); };
const existencia = async (cod: string) => Number((await q1<{ existencia: string }>("select existencia from insumos where codigo=$1", [cod]))!.existencia);

beforeAll(async () => {
  S = await prepararBase();
  [prop, admin, caja, cocina, despacho, consulta] = await Promise.all(["propietaria", "administracion", "caja", "cocina", "despacho", "consulta"].map((r) => actorDe(r as never)));
  await tx((t) => abrirTurno(t, caja, 2000));
});
afterAll(cerrarPool);

describe("recetas versionadas (solo propietaria o delegado)", () => {
  it("nueva versión: caja y administración sin delegación no pueden; aprobada cambia la fórmula sin tocar pedidos ya emitidos", async () => {
    const receta = await q1<{ id: string }>("select id from recetas where clase='producto' and producto_id=$1 and tamano_id=$2", [S.productos.MARG, S.tamanos.M]);
    const base = await q<{ insumo_id: string; subreceta_id: string; cantidad: string; merma_pct: string }>(
      "select c.* from receta_componentes c join receta_versiones v on v.id=c.version_id where v.receta_id=$1 and v.estado='aprobada'", [receta!.id]);
    const queso = S.insumos.QUE;
    const comps = base.map((c) => ({ insumo_id: c.insumo_id, subreceta_id: c.subreceta_id, cantidad: c.insumo_id === queso ? 180 : Number(c.cantidad), merma_pct: Number(c.merma_pct) }));
    await espera(tx((t) => crearVersion(t, caja, receta!.id, { componentes: comps })), "PROHIBIDO");
    await espera(tx((t) => crearVersion(t, admin, receta!.id, { componentes: comps })), "PROHIBIDO");
    await espera(tx((t) => crearVersion(t, prop, receta!.id, { componentes: [...comps, { insumo_id: queso, cantidad: 1 }] })), "VALIDACION"); // repetido
    // pedido emitido con la versión vigente
    const antes = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "servir", mesa: "4", items: [{ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1 }] }));
    const delegado = { ...admin, delegadoRecetas: true };
    const v = await tx((t) => crearVersion(t, delegado, receta!.id, { componentes: comps, notas: "Más queso (prueba)" }));
    await tx((t) => aprobarVersion(t, prop, v.version_id));
    await espera(tx((t) => aprobarVersion(t, prop, v.version_id)), "ESTADO"); // una aprobada no se vuelve a aprobar ni se edita
    const f = await tx((t) => formulaUnidad(t, { producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, extras: [], modalidad: "servir" }));
    expect(f.consumo.get(queso)).toBeCloseTo(180, 3);
    const congelado = await q1<{ c: string }>("select sum(-cantidad) c from kardex where pedido_id=$1 and insumo_id=$2 and tipo='consumo'", [antes.id, queso]);
    expect(Number(congelado!.c)).toBeCloseTo(150, 3);
    expect((await q("select 1 from receta_versiones where receta_id=$1 and estado='aprobada'", [receta!.id])).length).toBe(1);
    expect((await q("select 1 from bitacora where accion='receta.aprobar'")).length).toBeGreaterThanOrEqual(1);
  });
});

describe("compras y lotes", () => {
  it("recepción parcial crea lote con caducidad y kardex; no se recibe más de lo pedido", async () => {
    await espera(tx((t) => guardarProveedor(t, caja, { nombre: "Proveedor Ficticio" })), "PROHIBIDO");
    const prov = await tx((t) => guardarProveedor(t, prop, { nombre: "Distribuidora Ficticia S.A." }));
    const c = await tx((t) => crearCompra(t, prop, { proveedor_id: prov, items: [{ insumo_id: S.insumos.QUE, cantidad: 10000, costo_total_centavos: 9000 }] }));
    const item = await q1<{ id: string }>("select id from compra_items where compra_id=$1", [c.id]);
    const antes = await existencia("QUE");
    await tx((t) => recibirCompra(t, prop, c.id, { lineas: [{ item_id: item!.id, cantidad: 4000, caduca_en: "2027-01-15", lote: "LOTE-PRUEBA-1" }], documento_proveedor: "001-001-000000123", registrar_gasto: true }));
    expect(await existencia("QUE")).toBeCloseTo(antes + 4000, 3);
    expect((await q1<{ estado: string }>("select estado from compras where id=$1", [c.id]))!.estado).toBe("recibida_parcial");
    const lote = await q1<{ disponible: string; caduca_en: Date; costo_unitario: string }>("select * from lotes where codigo='LOTE-PRUEBA-1'");
    expect(Number(lote!.disponible)).toBe(4000);
    expect(Number(lote!.costo_unitario)).toBeCloseTo(0.9, 6);
    expect((await q("select 1 from kardex where tipo='compra' and lote_id=(select id from lotes where codigo='LOTE-PRUEBA-1')")).length).toBe(1);
    expect(Number((await q1<{ m: string }>("select sum(monto_centavos) m from gastos where compra_id=$1", [c.id]))!.m)).toBe(3600);
    await espera(tx((t) => recibirCompra(t, prop, c.id, { lineas: [{ item_id: item!.id, cantidad: 6001 }] })), "VALIDACION");
    await tx((t) => recibirCompra(t, prop, c.id, { lineas: [{ item_id: item!.id, cantidad: 6000, caduca_en: "2027-01-20" }] }));
    expect((await q1<{ estado: string }>("select estado from compras where id=$1", [c.id]))!.estado).toBe("recibida");
    await espera(tx((t) => recibirCompra(t, prop, c.id, { lineas: [{ item_id: item!.id, cantidad: 1 }] })), "ESTADO");
  });
});

describe("plataformas: firma, reenvío, cancelación y liquidación", () => {
  it("evento repetido se ignora; cancelación de la plataforma es idempotente; la liquidación concilia bruto, comisión y neto", async () => {
    await q("insert into mapeos_externos(canal, codigo_externo, producto_id, tamano_id) values ('ubereats','UE-MARG-M',$1,$2) on conflict do nothing", [S.productos.MARG, S.tamanos.M]);
    const pe = { id_externo: "UE-ORDER-777", local_externo: "LOCAL-DEMO", tipo_entrega: "pickup" as const, items: [{ codigo: "UE-MARG-M", cantidad: 2 }], total_centavos: 2100, pagado: true };
    const a = (await recibirPedidoExterno("ubereats", "evt-1", pe, { simulado: true, firmaValida: true })) as { id: string };
    const b = await recibirPedidoExterno("ubereats", "evt-1", pe, { simulado: true, firmaValida: true });
    expect(b).toMatchObject({ duplicado: true, pedido_id: a.id });
    const c = await recibirPedidoExterno("ubereats", "evt-2", pe, { simulado: true, firmaValida: true }); // otro evento, mismo pedido
    expect(c).toMatchObject({ id: a.id, duplicado: true });
    expect((await q("select 1 from pedidos where id_externo='UE-ORDER-777'")).length).toBe(1);
    await tx((t) => aceptarExterno(t, caja, a.id));
    await tx((t) => avanzarCocina(t, cocina, a.id, "listo"));
    await tx((t) => cerrarPedido(t, despacho, a.id, "retirar"));
    expect((await q1<{ cierre: string }>("select cierre from pedidos where id=$1", [a.id]))!.cierre).toBe("retirado");
    // un segundo pedido que la plataforma cancela antes de prepararse
    const x = (await recibirPedidoExterno("ubereats", "evt-3", { ...pe, id_externo: "UE-ORDER-778" }, { simulado: true, firmaValida: true })) as { id: string };
    await cancelacionExterna("ubereats", "evt-4", { id_externo: "UE-ORDER-778", local_externo: "LOCAL-DEMO", motivo: "cliente canceló" }, true);
    expect(await cancelacionExterna("ubereats", "evt-4", { id_externo: "UE-ORDER-778", local_externo: "LOCAL-DEMO", motivo: "cliente canceló" }, true)).toMatchObject({ duplicado: true });
    expect((await q1<{ estado: string }>("select estado from pedidos where id=$1", [x.id]))!.estado).toBe("cancelado");
    // liquidación: solo pedidos finalizados, una sola vez
    await espera(tx((t) => crearLiquidacion(t, caja, { canal: "ubereats", desde: hoy(), hasta: hoy(), comision_centavos: 630 })), "PROHIBIDO");
    const l = await tx((t) => crearLiquidacion(t, prop, { canal: "ubereats", desde: hoy(), hasta: hoy(), comision_centavos: 630, retenciones_centavos: 21 }));
    expect(l).toMatchObject({ pedidos: 1, venta_bruta_centavos: 2100, neto_esperado_centavos: 1449 });
    await espera(tx((t) => crearLiquidacion(t, prop, { canal: "ubereats", desde: hoy(), hasta: hoy(), comision_centavos: 0 })), "VALIDACION");
    const pago = await tx((t) => registrarPagoLiquidacion(t, prop, l.id, { neto_recibido_centavos: 1400, recibido_en: hoy(), referencia_bancaria: "UBER-LIQ-1" }));
    expect(pago).toMatchObject({ estado: "con_diferencia", diferencia_centavos: -49 });
    await espera(tx((t) => registrarPagoLiquidacion(t, prop, l.id, { neto_recibido_centavos: 1449, recibido_en: hoy(), referencia_bancaria: "UBER-LIQ-1" })), "ESTADO");
  });
});

describe("conciliación bancaria", () => {
  it("el extracto concilia la transferencia confirmada por caja; filas repetidas no se duplican", async () => {
    const r = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [{ producto_id: S.productos.MARG, tamano_id: S.tamanos.P, masa_id: S.masas.TRAD, cantidad: 1 }] }));
    const total = Number((await q1<{ t: string }>("select total_centavos t from pedidos where id=$1", [r.id]))!.t);
    await tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Ficticio Uno", referencia: "CONC-555", fecha_abono: hoy(), monto_centavos: total }));
    expect((await pendientesConciliacion()).pagos_sin_extracto.length).toBeGreaterThanOrEqual(1);
    const csv = `fecha;referencia;descripcion;monto\n${hoy()};CONC-555;Transferencia recibida;${(total / 100).toFixed(2)}\n${hoy()};OTRA-1;Depósito sin pedido;12.00\nmal;formato\n`;
    const i1 = await tx((t) => importarExtracto(t, prop, "Banco Ficticio Uno", csv));
    expect(i1).toMatchObject({ nuevas: 2, conciliadas: 1 });
    expect(i1.errores.length).toBe(1);
    const i2 = await tx((t) => importarExtracto(t, prop, "Banco Ficticio Uno", csv));
    expect(i2).toMatchObject({ nuevas: 0, repetidas: 2, conciliadas: 0 });
    const pend = await pendientesConciliacion();
    expect(pend.pagos_sin_extracto.some((p) => (p as { referencia_bancaria: string }).referencia_bancaria === "CONC-555")).toBe(false);
    expect(pend.movimientos_sin_conciliar.some((m) => (m as { referencia: string }).referencia === "OTRA-1")).toBe(true);
  });
});

describe("bot de WhatsApp (simulador local, sin envío real)", () => {
  it("conversación completa → pedido pendiente de pago; captura sola no confirma; mensaje repetido se ignora; derivación a persona", async () => {
    const tel = "+593990000001";
    const r1 = await procesarMensaje(tel, "hola", { simulado: true, idMensaje: "wamid.1" });
    expect(r1.respuestas[0]).toMatch(/Elige un producto/);
    expect(await procesarMensaje(tel, "hola", { simulado: true, idMensaje: "wamid.1" })).toMatchObject({ duplicado: true });
    await procesarMensaje(tel, "1", { simulado: true }); // primer producto
    await procesarMensaje(tel, "2", { simulado: true }); // tamaño
    const masa = await procesarMensaje(tel, "1", { simulado: true }); // masa
    expect(masa.respuestas.join(" ")).toMatch(/Extras/);
    await procesarMensaje(tel, "0", { simulado: true });
    await procesarMensaje(tel, "2", { simulado: true }); // continuar
    await procesarMensaje(tel, "2", { simulado: true }); // domicilio
    const corta = await procesarMensaje(tel, "aquí", { simulado: true });
    expect(corta.respuestas[0]).toMatch(/muy corta/);
    const res = await procesarMensaje(tel, "Av. Ficticia 100 y Calle Demo, casa verde", { simulado: true });
    expect(res.respuestas[0]).toMatch(/Total/);
    const fin = await procesarMensaje(tel, "1", { simulado: true, idMensaje: "wamid.9" });
    expect(fin.respuestas[0]).toMatch(/registrado/);
    expect(fin.respuestas[0]).toMatch(/\/t\//);
    const p = await q1<{ id: string; estado: string; estado_pago: string; modalidad: string }>("select * from pedidos where canal='whatsapp' and direccion_entrega like 'Av. Ficticia%'");
    expect(p).toMatchObject({ estado: "pendiente_pago", estado_pago: "pendiente", modalidad: "domicilio" });
    const cap = await procesarMensaje(tel, "", { simulado: true, imagen: true });
    expect(cap.respuestas[0]).toMatch(/no confirma el pago/);
    const p2 = await q1<{ estado: string; estado_pago: string }>("select * from pedidos where id=$1", [p!.id]);
    expect(p2).toMatchObject({ estado: "pendiente_pago", estado_pago: "por_verificar" });
    expect((await q("select 1 from comandas where pedido_id=$1", [p!.id])).length).toBe(0);
    await procesarMensaje(tel, "asesor", { simulado: true });
    expect((await q1<{ d: boolean }>("select derivada_a_humano d from conversaciones_whatsapp where telefono=$1", [tel]))!.d).toBe(true);
    expect((await procesarMensaje(tel, "sigo esperando", { simulado: true })).respuestas).toEqual([]);
    await espera(procesarMensaje("abc", "hola", { simulado: true }), "VALIDACION");
  });
});

describe("sesiones y cuentas", () => {
  it("clave incorrecta con mensaje genérico, bloqueo tras intentos fallidos, sesión revocada y cambio de rol invalida sesiones", async () => {
    await espera(iniciarSesion("nadie@demo.alhorno.test", "x", null, null), "NO_AUTENTICADO");
    const ok = await iniciarSesion("despacho@demo.alhorno.test", CLAVE_DEMO, null, "vitest");
    expect(await validarSesion(ok.token)).toMatchObject({ rol: "despacho" });
    const fila = await q1<{ id: string }>("select id from sesiones where id <> $1 limit 1", ["-"]);
    expect(fila!.id).not.toBe(ok.token); // en la base solo está el hash
    await tx((t) => actualizarUsuario(t, prop, despacho.usuarioId!, { rol: "consulta" }));
    expect(await validarSesion(ok.token)).toBeNull();
    await tx((t) => actualizarUsuario(t, prop, despacho.usuarioId!, { rol: "despacho" }));
    const ok2 = await iniciarSesion("despacho@demo.alhorno.test", CLAVE_DEMO, null, null);
    await cerrarSesion(ok2.token);
    expect(await validarSesion(ok2.token)).toBeNull();
    await espera(tx((t) => actualizarUsuario(t, caja, consulta.usuarioId!, { rol: "propietaria" })), "PROHIBIDO");
    for (let i = 0; i < 5; i++) await espera(iniciarSesion("consulta@demo.alhorno.test", "incorrecta", null, null), "NO_AUTENTICADO");
    await espera(iniciarSesion("consulta@demo.alhorno.test", CLAVE_DEMO, null, null), "LIMITE");
  });
});
