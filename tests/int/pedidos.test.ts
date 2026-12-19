// Integración PostgreSQL del motor de pedidos: canales, modalidades, consumo exacto por fórmula, transferencias,
// concurrencia por las últimas unidades, duplicados, cancelaciones, impresión y facturación simulada.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido, avanzarCocina, cerrarPedido, cancelarPedido, emitirComanda, aceptarExterno, vencerReservas } from "@/server/pedidos";
import { abrirTurno, cobrar, verificarTransferencia, avisoTransferencia, cerrarTurno } from "@/server/caja";
import { procesarCola, reimprimir, fijarEstadoSimulado, resolverTrabajo } from "@/server/impresion";
import { crearFactura, transmitir } from "@/server/fiscal/emision";
import { seguimientoPublico } from "@/server/tracker";
import { BOT_WHATSAPP, integracion, type Actor } from "@/server/seguridad/permisos";
import { ErrorDominio } from "@/server/errores";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor, cocina: Actor, prop: Actor, despacho: Actor, consulta: Actor;
const stock = async (cod: string) => q1<{ existencia: string; reservado: string }>("select existencia, reservado from insumos where codigo=$1", [cod]).then((r) => ({ ex: Number(r!.existencia), res: Number(r!.reservado) }));
const margM = () => ({ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1 });
const espera = async (p: Promise<unknown>, codigo: string) => { try { await p; } catch (e) { expect(e).toBeInstanceOf(ErrorDominio); expect((e as ErrorDominio).codigo).toBe(codigo); return e as ErrorDominio; } throw new Error(`se esperaba error ${codigo}`); };

beforeAll(async () => {
  S = await prepararBase();
  [caja, cocina, prop, despacho, consulta] = await Promise.all([actorDe("caja"), actorDe("cocina"), actorDe("propietaria"), actorDe("despacho"), actorDe("consulta")]);
  await tx((t) => abrirTurno(t, caja, 2000));
});
afterAll(cerrarPool);

describe("consumo exacto por fórmula", () => {
  it("una Margarita mediana tradicional para llevar consume la fórmula congelada; dos consumen exactamente el doble", async () => {
    const antes = await Promise.all(["HAR", "QUE", "CJM", "TOM"].map(stock));
    const r1 = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    const d1 = await Promise.all(["HAR", "QUE", "CJM", "TOM"].map(stock));
    // masa base 250 g → 600/1000 de harina = 150 g; queso 150 g; 1 caja mediana; salsa 80 g → tomate 80/(1−3 %) = 82.474 g
    expect(antes[0].ex - d1[0].ex).toBeCloseTo(150, 3);
    expect(antes[1].ex - d1[1].ex).toBeCloseTo(150, 3);
    expect(antes[2].ex - d1[2].ex).toBe(1);
    expect(antes[3].ex - d1[3].ex).toBeCloseTo(82.474, 3);
    await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ ...margM(), cantidad: 2 }] }));
    const d2 = await Promise.all(["HAR", "QUE", "CJM"].map(stock));
    expect(d1[0].ex - d2[0].ex).toBeCloseTo(300, 3);
    expect(d1[1].ex - d2[1].ex).toBeCloseTo(300, 3);
    expect(d1[2].ex - d2[2].ex).toBe(2);
    const k = await q("select * from kardex where pedido_id=$1 and tipo='consumo'", [r1.id]);
    expect(k.length).toBeGreaterThan(5);
    const p = await q1<{ estado: string; comanda_emitida_en: Date; eta_min: number; eta_max: number }>("select * from pedidos where id=$1", [r1.id]);
    expect(p!.estado).toBe("en_preparacion");
    expect([p!.eta_min, p!.eta_max]).toEqual([10, 25]);
  });

  it("para servir no consume caja (empaque según modalidad) y exige mesa", async () => {
    const antes = await stock("CJM");
    await espera(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "servir", items: [margM()] })), "VALIDACION");
    await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "servir", mesa: "5", items: [margM()] }));
    expect((await stock("CJM")).ex).toBe(antes.ex);
  });

  it("el precio lo calcula el servidor (tamaño + extras) y el cupón se valida", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", promocion_codigo: "demo10", items: [{ ...margM(), extras: [S.extras["EX-QUESO"]] }] }));
    const p = await q1<{ subtotal_centavos: string; descuento_centavos: string; total_centavos: string }>("select * from pedidos where id=$1", [r.id]);
    expect(Number(p!.subtotal_centavos)).toBe(1050 + 150);
    expect(Number(p!.descuento_centavos)).toBe(120);
    expect(Number(p!.total_centavos)).toBe(1080);
    await espera(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", promocion_codigo: "NOEXISTE", items: [margM()] })), "VALIDACION");
    await espera(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", descuento_manual_centavos: 100, items: [margM()] })), "PROHIBIDO");
  });
});

describe("WhatsApp → transferencia verificada por caja → comanda única", () => {
  it("flujo completo con tracker sincronizado", async () => {
    const r = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "domicilio", direccion_entrega: "Calle Ficticia 123", items: [margM()] }));
    expect(r.tracker_token).toBeTruthy();
    let p = await q1<{ estado: string; estado_pago: string }>("select * from pedidos where id=$1", [r.id]);
    expect(p).toMatchObject({ estado: "pendiente_pago", estado_pago: "pendiente" });
    expect((await stock("QUE")).res).toBeCloseTo(150, 3);
    // la comanda no se emite sin pago verificado
    await espera(tx((t) => emitirComanda(t, caja, r.id)), "ESTADO");
    // una imagen de comprobante NO confirma
    await tx((t) => avisoTransferencia(t, BOT_WHATSAPP, r.id, true));
    p = await q1("select * from pedidos where id=$1", [r.id]);
    expect(p).toMatchObject({ estado: "pendiente_pago", estado_pago: "por_verificar" });
    // monto incorrecto, banco no aceptado
    await espera(tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Ficticio Uno", referencia: "REF-1001", fecha_abono: hoy(), monto_centavos: 999 })), "VALIDACION");
    await espera(tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Inventado", referencia: "REF-1001", fecha_abono: hoy(), monto_centavos: 1050 })), "VALIDACION");
    // cocina no puede verificar transferencias
    await espera(tx((t) => verificarTransferencia(t, cocina, r.id, { banco: "Banco Ficticio Uno", referencia: "REF-1001", fecha_abono: hoy(), monto_centavos: 1050 })), "PROHIBIDO");
    const v = await tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Ficticio Uno", referencia: "REF-1001", fecha_abono: hoy(), monto_centavos: 1050 }));
    expect(v.comanda).toBeTruthy();
    p = await q1("select * from pedidos where id=$1", [r.id]);
    expect(p).toMatchObject({ estado: "en_preparacion", estado_pago: "pagado" });
    expect((await q("select * from comandas where pedido_id=$1", [r.id])).length).toBe(1);
    // segunda confirmación (doble clic) y referencia reutilizada en otro pedido
    await espera(tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Ficticio Uno", referencia: "REF-1002", fecha_abono: hoy(), monto_centavos: 1050 })), "CONFLICTO");
    const r2 = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [margM()] }));
    await espera(tx((t) => verificarTransferencia(t, caja, r2.id, { banco: "Banco Ficticio Uno", referencia: "ref-1001", fecha_abono: hoy(), monto_centavos: 1050 })), "CONFLICTO");
    // cocina y despacho: estados por modalidad; el tracker ve lo mismo
    await tx((t) => avanzarCocina(t, cocina, r.id, "en_horno"));
    await tx((t) => avanzarCocina(t, cocina, r.id, "listo"));
    await espera(tx((t) => cerrarPedido(t, despacho, r.id, "entregar_mostrador")), "ESTADO");
    await tx((t) => cerrarPedido(t, despacho, r.id, "despachar", { repartidor: "Repartidor propio demo" }));
    await espera(tx((t) => cerrarPedido(t, despacho, r.id, "confirmar_entrega", { evidencia: "" })), "VALIDACION");
    let tr = await seguimientoPublico(r.tracker_token!);
    expect(tr!.pasos.find((x) => x.estado === "actual")!.clave).toBe("en_camino");
    await tx((t) => cerrarPedido(t, despacho, r.id, "confirmar_entrega", { evidencia: "Recibió: cliente demo, código 4821" }));
    tr = await seguimientoPublico(r.tracker_token!);
    expect(tr!.pasos.every((x) => x.estado === "hecho")).toBe(true);
    expect(JSON.stringify(tr)).not.toContain("Calle Ficticia");
    expect(await seguimientoPublico("token-inexistente-xxxxxxxxxxxx")).toBeNull();
    const fin = await q1<{ cierre: string }>("select cierre from pedidos where id=$1", [r.id]);
    expect(fin!.cierre).toBe("entregado_domicilio");
  });

  it("reserva vencida y pago tardío: vuelve a verificar disponibilidad antes de la comanda", async () => {
    const r = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [margM()] }));
    await q("update pedidos set reserva_expira_en = now() - interval '1 minute' where id=$1", [r.id]);
    const antes = await stock("QUE");
    expect(await tx((t) => vencerReservas(t, caja))).toBeGreaterThanOrEqual(1);
    expect((await stock("QUE")).res).toBeCloseTo(antes.res - 150, 3);
    const v = await tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Ficticio Dos", referencia: "TARDIO-77", fecha_abono: hoy(), monto_centavos: 1050 }));
    expect(v.comanda).toBeTruthy();
  });
});

describe("concurrencia e integridad", () => {
  it("dos pedidos simultáneos por las últimas unidades: uno pasa, el otro falla y el stock nunca queda negativo", async () => {
    // dejar exactamente una gaseosa libre
    const g = await stock("GAS");
    const libre = g.ex - g.res;
    await tx(async (t) => { const { salidaFefo } = await import("@/server/inventario"); await salidaFefo(t, { insumo_id: S.insumos.GAS, cantidad: libre - 1, tipo: "ajuste_salida", motivo: "Prueba concurrencia", usuario_id: null }); });
    const pedir = () => tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ producto_id: S.productos.GAS, cantidad: 1 }] }));
    const res = await Promise.allSettled([pedir(), pedir(), pedir()]);
    expect(res.filter((x) => x.status === "fulfilled").length).toBe(1);
    const fallos = res.filter((x) => x.status === "rejected") as PromiseRejectedResult[];
    expect(fallos.every((f) => (f.reason as ErrorDominio).codigo === "STOCK")).toBe(true);
    const fin = await stock("GAS");
    expect(fin.ex).toBeGreaterThanOrEqual(0);
    expect(fin.res).toBeLessThanOrEqual(fin.ex);
  });

  it("la base rechaza stock negativo aunque se salte la aplicación", async () => {
    await expect(q("update insumos set existencia = -1 where codigo='SAL'")).rejects.toThrow();
    await expect(q("delete from bitacora")).rejects.toThrow();
    await expect(q("update kardex set cantidad = 1")).rejects.toThrow();
  });

  it("una solicitud repetida con la misma clave no duplica el pedido", async () => {
    const e = { canal: "mostrador" as const, modalidad: "para_llevar" as const, items: [margM()], clave_idempotencia: "pos-abc-123" };
    const a = await tx((t) => crearPedido(t, caja, e));
    const b = await tx((t) => crearPedido(t, caja, e));
    expect(b.id).toBe(a.id);
    expect(b.duplicado).toBe(true);
  });
  it("dos envíos SIMULTÁNEOS con la misma clave: un pedido y ambos reciben el mismo, sin error (AHP-003, prueba de carga)", async () => {
    const e = { canal: "mostrador" as const, modalidad: "para_llevar" as const, items: [margM()], clave_idempotencia: `pos-concurrente-${Date.now()}` };
    const rs = await Promise.allSettled([0, 1, 2, 3].map(() => tx((t) => crearPedido(t, caja, e))));
    expect(rs.map((r) => r.status)).toEqual(["fulfilled", "fulfilled", "fulfilled", "fulfilled"]);
    const ids = new Set(rs.map((r) => (r as PromiseFulfilledResult<{ id: string }>).value.id));
    expect(ids.size).toBe(1);
    expect((await q1<{ n: number }>("select count(*)::int n from pedidos where clave_idempotencia=$1", [e.clave_idempotencia]))!.n).toBe(1);
  });
});

describe("plataformas externas", () => {
  it("PedidosYa: reenvío no duplica; ingreso manual con el mismo id se rechaza; aceptar emite una comanda sin exigir transferencia", async () => {
    const e = { canal: "pedidosya" as const, modalidad: "domicilio" as const, local_externo: "LOCAL-DEMO", id_externo: "PY-900001", items: [margM()], externo: { total_centavos: 1050, pagado: true } };
    const a = await tx((t) => crearPedido(t, integracion("pedidosya"), e));
    const b = await tx((t) => crearPedido(t, integracion("pedidosya"), e));
    expect(b).toMatchObject({ id: a.id, duplicado: true });
    await espera(tx((t) => crearPedido(t, prop, { ...e, ingreso_manual: true })), "CONFLICTO");
    const p0 = await q1<{ estado: string; estado_pago: string; tracker_hash: string | null }>("select * from pedidos where id=$1", [a.id]);
    expect(p0).toMatchObject({ estado: "recibido", estado_pago: "pagado_plataforma", tracker_hash: null });
    await tx((t) => aceptarExterno(t, caja, a.id));
    const p1 = await q1<{ estado: string }>("select * from pedidos where id=$1", [a.id]);
    expect(p1!.estado).toBe("en_preparacion");
    await espera(tx((t) => cobrar(t, caja, a.id, { metodo: "efectivo", monto_centavos: 1050 })), "VALIDACION");
  });

  it("Uber Eats con mapeo incompleto no se puede aceptar", async () => {
    const a = await tx((t) => crearPedido(t, integracion("ubereats"), { canal: "ubereats", modalidad: "retirar", id_externo: "UE-abc-1", items: [], externo: { mapeo_incompleto: true, total_centavos: 900 } }));
    await espera(tx((t) => aceptarExterno(t, caja, a.id)), "ESTADO");
  });
});

describe("cancelaciones", () => {
  it("antes de la comanda libera reservas; después registra merma sin devolver stock", async () => {
    const r = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [margM()] }));
    const conReserva = await stock("QUE");
    await tx((t) => cancelarPedido(t, caja, r.id, "Cliente desistió"));
    expect((await stock("QUE")).res).toBeCloseTo(conReserva.res - 150, 3);
    const m = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    const tras = await stock("QUE");
    await espera(tx((t) => cancelarPedido(t, caja, m.id, "Error de pedido")), "PROHIBIDO");
    await tx((t) => cancelarPedido(t, prop, m.id, "Error de pedido"));
    expect((await stock("QUE")).ex).toBe(tras.ex);
    const mermas = await q("select * from mermas where pedido_id=$1 and origen='cancelacion'", [m.id]);
    expect(mermas.length).toBeGreaterThan(0);
  });
});

describe("impresión de comandas", () => {
  it("una comanda original por pedido; falla de impresora no duplica ni reinicia el reloj; copia autorizada", async () => {
    await tx((t) => fijarEstadoSimulado(t, prop, "cocina", "sin_papel"));
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    const reloj = await q1<{ comanda_emitida_en: Date }>("select comanda_emitida_en from pedidos where id=$1", [r.id]);
    await tx((t) => procesarCola(t, "cocina"));
    let jobs = await q<{ id: string; estado: string; es_copia: boolean }>("select * from trabajos_impresion where pedido_id=$1", [r.id]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].estado).toBe("error");
    await tx((t) => fijarEstadoSimulado(t, prop, "cocina", "lista"));
    await tx((t) => procesarCola(t, "cocina"));
    jobs = await q("select * from trabajos_impresion where pedido_id=$1", [r.id]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].estado).toBe("impreso");
    await espera(tx((t) => reimprimir(t, despacho, jobs[0].id, "Se manchó")), "PROHIBIDO");
    const c = await tx((t) => reimprimir(t, cocina, jobs[0].id, "Se manchó la comanda"));
    expect(c.copia).toBe(1);
    const copia = await q1<{ contenido: string; es_copia: boolean }>("select * from trabajos_impresion where id=$1", [c.id]);
    expect(copia!.contenido).toContain("COPIA 1");
    expect(copia!.contenido).not.toMatch(/\$\d/); // sin precios en cocina
    expect((await q("select * from comandas where pedido_id=$1", [r.id])).length).toBe(1);
    const reloj2 = await q1<{ comanda_emitida_en: Date }>("select comanda_emitida_en from pedidos where id=$1", [r.id]);
    expect(reloj2!.comanda_emitida_en.getTime()).toBe(reloj!.comanda_emitida_en.getTime());
    // acuse perdido → incierto, no se reintenta solo
    await tx((t) => fijarEstadoSimulado(t, prop, "cocina", "acuse_perdido"));
    const r2 = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await tx((t) => procesarCola(t, "cocina"));
    await tx((t) => procesarCola(t, "cocina"));
    const j2 = await q<{ id: string; estado: string; intentos: number }>("select * from trabajos_impresion where pedido_id=$1", [r2.id]);
    expect(j2[0]).toMatchObject({ estado: "incierto", intentos: 1 });
    await tx((t) => resolverTrabajo(t, caja, j2[0].id, "confirmar_impreso"));
    await tx((t) => fijarEstadoSimulado(t, prop, "cocina", "lista"));
  });
});

describe("cobro, facturación simulada y cierre de caja", () => {
  it("cobra, factura (simulada, sin validez) y no duplica documentos", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await espera(tx((t) => crearFactura(t, caja, r.id, { tipo: "consumidor_final" })), "ESTADO");
    await espera(tx((t) => cobrar(t, cocina, r.id, { metodo: "efectivo", monto_centavos: 1050 })), "PROHIBIDO");
    const c = await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1050, recibido_centavos: 2000 }));
    expect(c.cambio_centavos).toBe(950);
    await espera(tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 100 })), "ESTADO");
    const f = await tx((t) => crearFactura(t, caja, r.id, { tipo: "consumidor_final" }));
    expect(f.clave_acceso).toMatch(/^\d{49}$/);
    const out = await transmitir(caja, f.id);
    expect(out.estado).toBe("autorizado_simulado");
    const comp = await q1<{ simulado: boolean; certificado_prueba: boolean; xml_firmado: string }>("select * from comprobantes where id=$1", [f.id]);
    expect(comp).toMatchObject({ simulado: true, certificado_prueba: true });
    expect(comp!.xml_firmado).toContain("<ds:Signature");
    expect(comp!.xml_firmado).toContain("<importeTotal>10.50</importeTotal>");
    await espera(tx((t) => crearFactura(t, caja, r.id, { tipo: "consumidor_final" })), "CONFLICTO");
    expect((await q1<{ estado_fiscal: string }>("select estado_fiscal from pedidos where id=$1", [r.id]))!.estado_fiscal).toBe("simulado");
  });

  it("consumidor final no supera USD 50", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ ...margM(), tamano_id: S.tamanos.F, cantidad: 4 }] }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "tarjeta", monto_centavos: 5800 }));
    await espera(tx((t) => crearFactura(t, caja, r.id, { tipo: "consumidor_final" })), "VALIDACION");
    await espera(tx((t) => crearFactura(t, caja, r.id, { tipo: "cedula", identificacion: "1234567890", razon_social: "Comprador Demo" })), "VALIDACION");
    const f = await tx((t) => crearFactura(t, caja, r.id, { tipo: "cedula", identificacion: "1710034065", razon_social: "Comprador Ficticio" }));
    expect(f.secuencial).toBeGreaterThan(1);
  });

  it("el arqueo detecta diferencias y exige explicación", async () => {
    await espera(tx((t) => cerrarTurno(t, consulta, { efectivo_contado_centavos: 0 })), "PROHIBIDO");
    await espera(tx((t) => cerrarTurno(t, caja, { efectivo_contado_centavos: 0 })), "VALIDACION");
    const r = await tx((t) => cerrarTurno(t, caja, { efectivo_contado_centavos: 0, observaciones: "Prueba de diferencia de arqueo" }));
    expect(r.diferencia_centavos).toBeLessThan(0);
    expect(r.efectivo_esperado_centavos).toBe(2000 + 1050);
  });
});

function hoy() { return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10); }
