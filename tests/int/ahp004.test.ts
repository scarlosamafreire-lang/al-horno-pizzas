// AHP-004: edición controlada de pedidos, devoluciones parciales, reembolsos, caja y hallazgos reproducidos.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido, vencerReservas } from "@/server/pedidos";
import { abrirTurno, verificarTransferencia } from "@/server/caja";
import { BOT_WHATSAPP, type Actor } from "@/server/seguridad/permisos";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor;
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const stock = async (cod: string) => q1<{ existencia: string; reservado: string }>("select existencia, reservado from insumos where codigo=$1", [cod]).then((r) => ({ ex: Number(r!.existencia), res: Number(r!.reservado) }));
const margM = () => ({ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1 });

beforeAll(async () => {
  S = await prepararBase();
  caja = await actorDe("caja");
  await tx((t) => abrirTurno(t, caja, 2000));
});
afterAll(cerrarPool);

describe("H-26: pago tardío tras vencer la reserva", () => {
  it("la comanda consume los insumos y no deja reservado inflado", async () => {
    const antes = await stock("QUE");
    const r = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [margM()] }));
    await q("update pedidos set reserva_expira_en = now() - interval '1 minute' where id=$1", [r.id]);
    await tx((t) => vencerReservas(t, caja));
    const v = await tx((t) => verificarTransferencia(t, caja, r.id, { banco: "Banco Ficticio Dos", referencia: "H26-TARDIO", fecha_abono: hoy(), monto_centavos: 1050 }));
    expect(v.comanda).toBeTruthy();
    const consumo = await q1<{ n: string; c: string }>("select count(*) n, coalesce(-sum(cantidad),0) c from kardex k join insumos i on i.id=k.insumo_id where k.pedido_id=$1 and k.tipo='consumo' and i.codigo='QUE'", [r.id]);
    expect(Number(consumo!.c)).toBeCloseTo(150, 3);
    const despues = await stock("QUE");
    expect(despues.ex).toBeCloseTo(antes.ex - 150, 3);
    expect(despues.res).toBeCloseTo(antes.res, 3);
  });
});

// ───────────────────────── §3 edición controlada ─────────────────────────
import { avanzarCocina, cerrarPedido } from "@/server/pedidos";
import { cobrar, reembolsar } from "@/server/caja";
import { editarPedido, confirmarModificacion, versionesPedido } from "@/server/edicion";
import { registrarDevolucion, reembolsarSaldo, devolvible } from "@/server/devoluciones";
import { crearFactura, transmitir } from "@/server/fiscal/emision";
import { resumenFinanciero } from "@/server/finanzas";
import { ErrorDominio } from "@/server/errores";

const espera = async (p: Promise<unknown>, codigo: string) => { try { await p; } catch (e) { expect(e).toBeInstanceOf(ErrorDominio); expect((e as ErrorDominio).codigo).toBe(codigo); return e as ErrorDominio; } throw new Error(`se esperaba error ${codigo}`); };
const pedido = (id: string) => q1<{ total_centavos: string; revision: number; revision_cocina: number; estado_pago: string; estado: string; version: number }>("select * from pedidos where id=$1", [id]);
const gas = () => ({ producto_id: S.productos.GAS, cantidad: 1 });
const items = (id: string) => q<{ id: string; producto_id: string; cantidad: number; total_centavos: string }>("select id, producto_id, cantidad, total_centavos from pedido_items where pedido_id=$1 order by id", [id]);
async function entregar(id: string) {
  const cocina = await actorDe("cocina"), despacho = await actorDe("despacho");
  await tx((t) => avanzarCocina(t, cocina, id, "en_horno"));
  await tx((t) => avanzarCocina(t, cocina, id, "listo"));
  await tx((t) => cerrarPedido(t, despacho, id, "entregar_mostrador"));
}

describe("§3 edición de pedidos", () => {
  it("antes de la comanda: ajusta la reserva, versiona y no borra el original", async () => {
    const r = await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [margM()] }));
    const antes = await stock("GAS");
    const [l] = await items(r.id);
    await espera(tx((t) => editarPedido(t, caja, r.id, { items: [{ ...margM(), item_id: l.id }, gas()], motivo: "" })), "VALIDACION");
    const e = await tx((t) => editarPedido(t, caja, r.id, { items: [{ ...margM(), item_id: l.id }, gas()], motivo: "Cliente agrega bebida por WhatsApp" }));
    expect(e.cambios.map((c: { tipo: string }) => c.tipo)).toEqual(["agregado"]);
    const p = await pedido(r.id);
    expect(Number(p!.total_centavos)).toBeGreaterThan(1050);
    expect(p!.revision).toBe(2);
    expect(p!.revision_cocina).toBe(2); // sin comanda no hay aviso pendiente a cocina
    expect((await stock("GAS")).res).toBeCloseTo(antes.res + 1, 3);
    const v = (await versionesPedido(r.id)) as { revision: number; items: unknown[] }[];
    expect(v.map((x) => x.revision)).toEqual([1, 2]);
    expect(v[0].items).toHaveLength(1);
    // la versión es inmutable
    await expect(q("update pedido_versiones set motivo='x' where pedido_id=$1", [r.id])).rejects.toThrow();
  });

  it("en cocina: cobra la diferencia, avisa a cocina y consume solo lo añadido", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1050 }));
    const [l] = await items(r.id);
    const gasAntes = await stock("GAS");
    // cocina no modifica pedidos; caja y administración sí (con motivo y aviso a cocina)
    await espera(tx(async (t) => editarPedido(t, await actorDe("cocina"), r.id, { items: [{ ...margM(), item_id: l.id }, gas()], motivo: "Agrega bebida" })), "PROHIBIDO");
    const admin = await actorDe("administracion");
    const e = await tx((t) => editarPedido(t, admin, r.id, { items: [{ ...margM(), item_id: l.id }, gas()], motivo: "Agrega bebida" }));
    expect(e.diferencia_centavos).toBeGreaterThan(0);
    expect(e.estado_pago).toBe("pendiente");
    let p = await pedido(r.id);
    expect(p!.revision).toBe(2); expect(p!.revision_cocina).toBe(1);
    expect((await stock("GAS")).ex).toBeCloseTo(gasAntes.ex - 1, 3);
    const aviso = await q1<{ contenido: string }>("select contenido from trabajos_impresion where pedido_id=$1 and clave like '%:v2:original'", [r.id]);
    expect(aviso!.contenido).toContain("MODIFICACIÓN");
    expect(aviso!.contenido).toContain("+ AGREGAR");
    const kardexV2 = await q1<{ n: string }>("select count(*) n from kardex where pedido_id=$1 and motivo like 'Modificación del pedido (versión 2)%'", [r.id]);
    expect(Number(kardexV2!.n)).toBeGreaterThan(0);
    // cocina da por enterado
    const cocina = await actorDe("cocina");
    await tx((t) => confirmarModificacion(t, cocina, r.id));
    p = await pedido(r.id);
    expect(p!.revision_cocina).toBe(2);
    // cobra la diferencia
    await tx((t) => cobrar(t, caja, r.id, { metodo: "tarjeta", monto_centavos: e.diferencia_centavos }));
    expect((await pedido(r.id))!.estado_pago).toBe("pagado");
    // quita la bebida: saldo a favor, merma informativa (no recupera stock sin verificación)
    const its = await items(r.id);
    const pz = its.find((i) => i.producto_id === S.productos.MARG)!;
    const e2 = await tx((t) => editarPedido(t, admin, r.id, { items: [{ ...margM(), item_id: pz.id }], motivo: "Cliente ya no quiere la bebida" }));
    expect(e2.saldo_centavos).toBeLessThan(0);
    const m = await q1<{ n: string }>("select count(*) n from mermas where pedido_id=$1 and origen='modificacion'", [r.id]);
    expect(Number(m!.n)).toBe(1);
    // devolución del saldo a favor, con tope
    await espera(tx((t) => reembolsarSaldo(t, admin, r.id, { metodo: "efectivo", monto_centavos: -e2.saldo_centavos + 1 })), "VALIDACION");
    await tx((t) => reembolsarSaldo(t, admin, r.id, { metodo: "efectivo", monto_centavos: -e2.saldo_centavos, clave_idempotencia: "saldo-1" }));
    const dup = await tx((t) => reembolsarSaldo(t, admin, r.id, { metodo: "efectivo", monto_centavos: -e2.saldo_centavos, clave_idempotencia: "saldo-1" }));
    expect(dup.duplicado).toBe(true);
    await espera(tx((t) => reembolsarSaldo(t, admin, r.id, { metodo: "efectivo", monto_centavos: 1 })), "ESTADO");
    expect((await pedido(r.id))!.estado_pago).toBe("pagado");
  });

  it("un pedido entregado no se edita: se devuelve", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1050 }));
    await entregar(r.id);
    const [l] = await items(r.id);
    await espera(tx((t) => editarPedido(t, caja, r.id, { items: [{ ...margM(), item_id: l.id, cantidad: 2 }], motivo: "Tarde" })), "ESTADO");
  });
});

// ───────────────────────── §4 devoluciones ─────────────────────────
describe("§4 devoluciones y reembolsos", () => {
  it("devolución parcial con reembolso; sin duplicados ni montos mayores a lo cobrado", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ ...margM(), cantidad: 2 }, gas()] }));
    const total = Number((await pedido(r.id))!.total_centavos);
    await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: total }));
    // no se devuelve antes de entregar
    const its = await items(r.id);
    const pz = its.find((i) => i.producto_id === S.productos.MARG)!;
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 1 }], motivo: "Pizza quemada" })), "ESTADO");
    await entregar(r.id);
    const queAntes = await stock("QUE");
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 1 }], motivo: "" })), "VALIDACION");
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 3 }], motivo: "Pizza quemada" })), "VALIDACION");
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 1 }], motivo: "Pizza quemada", reembolso: { metodo: "efectivo", monto_centavos: 1051 } })), "VALIDACION");
    // menos dinero que el valor devuelto exige explicación
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 1 }], motivo: "Pizza quemada", reembolso: { metodo: "efectivo", monto_centavos: 500 } })), "VALIDACION");
    const d = await tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 1 }], motivo: "Pizza quemada", reembolso: { metodo: "efectivo", monto_centavos: 1050 }, clave_idempotencia: "dev-1" }));
    expect(d).toMatchObject({ valor_centavos: 1050, reembolso_centavos: 1050, tratamiento_fiscal: "sin_comprobante" });
    const dup = await tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: pz.id, cantidad: 1 }], motivo: "Pizza quemada", reembolso: { metodo: "efectivo", monto_centavos: 1050 }, clave_idempotencia: "dev-1" }));
    expect(dup.duplicado).toBe(true);
    // los insumos NO vuelven al inventario: quedan como merma de devolución
    expect((await stock("QUE")).ex).toBeCloseTo(queAntes.ex, 3);
    const m = await q1<{ c: string }>("select coalesce(sum(cantidad),0) c from mermas mm join insumos i on i.id=mm.insumo_id where pedido_id=$1 and origen='devolucion' and i.codigo='QUE'", [r.id]);
    expect(Number(m!.c)).toBeCloseTo(150, 3);
    const info = await devolvible(r.id);
    expect(info.lineas.find((l) => l.id === pz.id)!.disponible).toBe(1);
    expect(info.cobrado_neto_centavos).toBe(total - 1050);
    // la base de datos impide reembolsar por encima del pago aunque se salte la lógica
    const pago = await q1<{ id: string }>("select id from pagos where pedido_id=$1", [r.id]);
    await expect(q("insert into reembolsos(pago_id, pedido_id, metodo, monto_centavos, motivo, usuario_id) values ($1,$2,'efectivo',$3,'prueba directa',$4)", [pago!.id, r.id, total, caja.usuarioId])).rejects.toThrow();
    // el reverso total del pago devuelve solo el resto
    await espera(tx((t) => reembolsar(t, caja, pago!.id, "Cliente devuelve todo")), "PROHIBIDO");
    await tx(async (t) => reembolsar(t, await actorDe("administracion"), pago!.id, "Cliente devuelve todo"));
    const s = await q1<{ s: string }>("select sum(monto_centavos) s from reembolsos where pedido_id=$1", [r.id]);
    expect(Number(s!.s)).toBe(total);
    expect((await pedido(r.id))!.estado_pago).toBe("reembolsado");
  });

  it("autorización por monto y recuperación física solo con permiso", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ ...margM(), cantidad: 2 }, gas()] }));
    const total = Number((await pedido(r.id))!.total_centavos);
    await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: total }));
    await entregar(r.id);
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: "total", motivo: "Pedido equivocado", reembolso: { metodo: "efectivo", monto_centavos: total } })), "PROHIBIDO");
    const admin = await actorDe("administracion");
    const gasItem = (await items(r.id)).find((i) => i.producto_id === S.productos.GAS)!;
    const gasAntes = await stock("GAS");
    await espera(tx((t) => registrarDevolucion(t, caja, r.id, { lineas: [{ item_id: gasItem.id, cantidad: 1 }], motivo: "Bebida sellada devuelta", destino_insumos: "recuperado", reembolso: { metodo: "efectivo", monto_centavos: Number(gasItem.total_centavos) } })), "PROHIBIDO");
    await tx((t) => registrarDevolucion(t, admin, r.id, { lineas: [{ item_id: gasItem.id, cantidad: 1 }], motivo: "Bebida sellada devuelta", destino_insumos: "recuperado", reembolso: { metodo: "efectivo", monto_centavos: Number(gasItem.total_centavos) } }));
    expect((await stock("GAS")).ex).toBeCloseTo(gasAntes.ex + 1, 3);
    const d = await tx((t) => registrarDevolucion(t, admin, r.id, { lineas: "total", motivo: "Resto del pedido equivocado", reembolso: { metodo: "efectivo", monto_centavos: total - Number(gasItem.total_centavos) } }));
    expect(d.valor_centavos).toBe(total - Number(gasItem.total_centavos));
    expect((await pedido(r.id))!.estado_pago).toBe("reembolsado");
    await espera(tx((t) => registrarDevolucion(t, admin, r.id, { lineas: "total", motivo: "Otra vez" })), "VALIDACION");
  });

  it("factura a comprador identificado → nota de crédito parcial simulada; consumidor final → interno", async () => {
    const admin = await actorDe("administracion");
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ ...margM(), cantidad: 2 }] }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "tarjeta", monto_centavos: 2100 }));
    const f = await tx((t) => crearFactura(t, caja, r.id, { tipo: "cedula", identificacion: "1710034065", razon_social: "Comprador Ficticio" }));
    await transmitir(caja, f.id);
    await entregar(r.id);
    const [l] = await items(r.id);
    const d = await tx((t) => registrarDevolucion(t, admin, r.id, { lineas: [{ item_id: l.id, cantidad: 1 }], motivo: "Pizza fría", reembolso: { metodo: "tarjeta", monto_centavos: 1050, referencia: "ANUL-0001" } }));
    expect(d.tratamiento_fiscal).toBe("nota_credito");
    const nc = await q1<{ cod_doc: string; importe_total_centavos: string; simulado: boolean; documento_modificado_id: string }>("select * from comprobantes where id=$1", [d.comprobante_id]);
    expect(nc).toMatchObject({ cod_doc: "04", simulado: true, documento_modificado_id: f.id });

    const r2 = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await tx((t) => cobrar(t, caja, r2.id, { metodo: "efectivo", monto_centavos: 1050 }));
    const f2 = await tx((t) => crearFactura(t, caja, r2.id, { tipo: "consumidor_final" }));
    await transmitir(caja, f2.id);
    await entregar(r2.id);
    const d2 = await tx((t) => registrarDevolucion(t, caja, r2.id, { lineas: "total", motivo: "Pedido equivocado", reembolso: { metodo: "efectivo", monto_centavos: 1050 } }));
    expect(d2.tratamiento_fiscal).toBe("interno_consumidor_final");
    expect(d2.comprobante_id).toBeNull();
  });

  it("finanzas: la devolución resta a la venta y su merma no se cuenta dos veces", async () => {
    const f = await resumenFinanciero({ desde: hoy(), hasta: hoy() });
    const dev = await q1<{ t: string }>("select (select coalesce(sum(valor_centavos),0) from devoluciones) + (select coalesce(sum(r.monto_centavos),0) from reembolsos r join pedidos p on p.id=r.pedido_id where r.devolucion_id is null and p.estado='finalizado' and r.motivo like 'Reverso del pago:%') t");
    expect(f.devoluciones_centavos).toBe(Number(dev!.t));
    expect(f.venta_neta_centavos).toBe(f.ventas_centavos - f.devoluciones_centavos);
    const mermasOp = await q1<{ c: string }>("select coalesce(sum(costo_centavos),0) c from mermas where origen not in ('modificacion','devolucion')");
    expect(f.mermas_centavos).toBe(Math.round(Number(mermasOp!.c)));
  });
});

// ───────────────────────── §5 caja reforzada (al final: cierra el turno) ─────────────────────────
import { cerrarTurno, resumenTurno } from "@/server/caja";
describe("§5 caja: pago mixto, conciliación y arqueo por denominaciones", () => {
  it("pago mixto, transferencia pendiente fuera del ingreso y cierre con conteo", async () => {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ ...margM(), cantidad: 2 }] }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1000, recibido_centavos: 1000 }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "tarjeta", monto_centavos: 1100 }));
    expect((await pedido(r.id))!.estado_pago).toBe("pagado");
    // un aviso de transferencia sin verificar no es ingreso
    await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", items: [margM()] }));
    const turno = await q1<{ id: string }>("select id from turnos_caja where estado='abierto'");
    const res = await tx((t) => resumenTurno(t, turno!.id));
    expect(res.pedidos_pago_mixto).toBeGreaterThanOrEqual(1);
    const tarj = res.conciliacion.find((c) => c.metodo === "tarjeta")!;
    expect(tarj.neto_centavos).toBe(tarj.cobrado_centavos - tarj.reembolsado_centavos);
    expect(res.por_usuario.some((u) => u.usuario === caja.nombre)).toBe(true);
    // conteo que no cuadra con el monto declarado → rechazo; diferencia sin explicación → rechazo
    const esperado = res.efectivo_esperado_centavos;
    const billetes = Math.floor(esperado / 100), resto = esperado - billetes * 100;
    const conteo: Record<string, number> = { "100": billetes, "1": resto };
    await espera(tx((t) => cerrarTurno(t, caja, { efectivo_contado_centavos: esperado + 1, denominaciones: conteo })), "VALIDACION");
    await espera(tx((t) => cerrarTurno(t, caja, { efectivo_contado_centavos: NaN, denominaciones: { "300": 1 } })), "VALIDACION");
    await espera(tx((t) => cerrarTurno(t, caja, { efectivo_contado_centavos: NaN, denominaciones: conteo, tarjeta_lote_centavos: tarj.neto_centavos - 100 })), "VALIDACION");
    const c = await tx((t) => cerrarTurno(t, caja, { efectivo_contado_centavos: NaN, denominaciones: conteo, tarjeta_lote_centavos: tarj.neto_centavos }));
    expect(c.diferencia_centavos).toBe(0);
    expect(c.arqueo.diferencia_tarjeta_centavos).toBe(0);
    const t = await q1<{ arqueo: { denominaciones: Record<string, number> } }>("select arqueo from turnos_caja where id=$1", [turno!.id]);
    expect(t!.arqueo.denominaciones["100"]).toBe(billetes);
  });
});
