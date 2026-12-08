// AHP-003 §3: indicadores financieros que no inducen a error. Casos FICTICIOS en una base aislada:
// pedido pendiente, reserva de WhatsApp sin verificar, cancelación, reembolso, descuentos financiados por el local
// y por la plataforma, IVA, costo y comisión faltantes, liquidación parcial, diferencias bancarias y no doble registro.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido, avanzarCocina, cerrarPedido, cancelarPedido, aceptarExterno } from "@/server/pedidos";
import { abrirTurno, cobrar, reembolsar } from "@/server/caja";
import { recibirPedidoExterno } from "@/server/canales/marketplaces";
import { resumenFinanciero, rentabilidadPorProducto, rentabilidadPorCanal, crearLiquidacion, registrarPagoLiquidacion, importarExtracto, exportarVentasCsv, celdaCsv } from "@/server/finanzas";
import { BOT_WHATSAPP, integracion, type Actor } from "@/server/seguridad/permisos";
import { ErrorDominio } from "@/server/errores";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor, cocina: Actor, prop: Actor;
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const R = () => ({ desde: hoy(), hasta: hoy() });
const margM = (n = 1) => ({ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: n }); // $10,50 IVA incluido (ficticio)
const espera = async (p: Promise<unknown>, codigo: string) => { try { await p; } catch (e) { expect(e).toBeInstanceOf(ErrorDominio); expect((e as ErrorDominio).codigo).toBe(codigo); return; } throw new Error(`se esperaba ${codigo}`); };

async function ventaMostrador(n = 1) {
  const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM(n)] }));
  const total = Number((await q1<{ t: string }>("select total_centavos t from pedidos where id=$1", [r.id]))!.t);
  await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: total, recibido_centavos: total }));
  await tx((t) => avanzarCocina(t, cocina, r.id, "listo"));
  await tx((t) => cerrarPedido(t, caja, r.id, "entregar_mostrador", {}));
  return { id: r.id, total };
}
async function externo(canal: "pedidosya" | "ubereats", idx: string, d: { aporte?: number; local?: number } = {}) {
  const codigo = canal === "pedidosya" ? "PY-MARG-M" : "UE-marg-mediana";
  const desc = d.aporte ?? d.local ?? 0;
  const r = await recibirPedidoExterno(canal, `ev-${idx}`, { id_externo: `${canal}-${idx}`, local_externo: "LOCAL-DEMO", tipo_entrega: "pickup",
    items: [{ codigo, cantidad: 2 }], total_centavos: 2100 - desc, descuento_centavos: desc, descuento_financiado_por: d.aporte ? "plataforma" : d.local ? "local" : undefined, pagado: true }, { simulado: true, firmaValida: true, actor: integracion(canal) });
  const id = (r as { id: string }).id;
  await tx((t) => aceptarExterno(t, caja, id));
  await tx((t) => avanzarCocina(t, cocina, id, "listo"));
  await tx((t) => cerrarPedido(t, caja, id, "retirar", {}));
  return id;
}

beforeAll(async () => {
  S = await prepararBase();
  [caja, cocina, prop] = await Promise.all([actorDe("caja"), actorDe("cocina"), actorDe("propietaria")]);
  await tx((t) => abrirTurno(t, caja, 2000));
});
afterAll(cerrarPool);

describe("ventas realizadas frente a pedidos recibidos", () => {
  it("una reserva de WhatsApp sin transferencia verificada NO es venta; un pedido en cocina tampoco", async () => {
    await tx((t) => crearPedido(t, BOT_WHATSAPP, { canal: "whatsapp", modalidad: "retirar", referencia_retiro: "Demo", items: [margM()] }));
    await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] })); // en preparación, sin cobro
    const r = await resumenFinanciero(R());
    expect(r.ventas_centavos).toBe(0);
    expect(r.pedidos_recibidos.cantidad).toBe(2);
    expect(r.reservas_whatsapp_pendientes.cantidad).toBe(1);
    expect(r.en_proceso.cantidad).toBe(2);
    expect(r.resultado_operativo_centavos).toBe(0 - r.gastos_centavos - r.mermas_centavos); // sin ventas no hay margen
  });

  it("la venta finalizada cuenta con su base neta de IVA y el margen se calcula sin IVA", async () => {
    const v = await ventaMostrador(2); // $21,00 con IVA 15 % → base 18,26 + IVA 2,74
    const r = await resumenFinanciero(R());
    expect(r.ventas_centavos).toBe(v.total);
    expect(r.venta_realizada.base_neta_centavos).toBe(1826);
    expect(r.venta_realizada.iva_centavos).toBe(274);
    const prod = (await rentabilidadPorProducto(R())).find((x) => x.producto.startsWith("Margarita") && x.tamano === "Mediana")!;
    expect(prod.ventas_netas_centavos).toBe(1826);
    expect(prod.costo_centavos).not.toBeNull();
    expect(prod.margen_pct).toBeCloseTo(((1826 - prod.costo_centavos!) / 1826) * 100, 0);
  });

  it("cancelación y reembolso se separan: el reembolso resta, la cancelación no es venta", async () => {
    const c = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await tx((t) => cancelarPedido(t, prop, c.id, "Cliente se retiró (prueba)"));
    const v = await ventaMostrador(1);
    const pago = await q1<{ id: string }>("select id from pagos where pedido_id=$1", [v.id]);
    await tx((t) => reembolsar(t, prop, pago!.id, "Pizza fría (prueba)"));
    const r = await resumenFinanciero(R());
    expect(r.cancelaciones.cantidad).toBe(1);
    expect(r.devoluciones_centavos).toBe(v.total);
    expect(r.venta_neta_centavos).toBe(r.ventas_centavos - v.total);
  });
});

describe("comisiones, costos faltantes y resultado incompleto", () => {
  it("sin contrato de comisión cargado, el resultado es NO calculable (no se pone cero)", async () => {
    await externo("ubereats", "sin-contrato");
    const r = await resumenFinanciero(R());
    expect(r.resultado.estado).toBe("incompleto");
    expect(r.resultado.faltantes.join(" ")).toMatch(/comisi/i);
    expect(r.resultado_operativo_centavos).toBeNull();
    const ue = (await rentabilidadPorCanal(R())).find((c) => c.canal === "ubereats")!;
    expect(ue.comision_centavos).toBeNull();
    expect(ue.margen_centavos).toBeNull();
  });

  it("con contrato la comisión es ESTIMADA; tras la liquidación se usa la REAL sin duplicarla", async () => {
    await q("update integraciones set comision_pct = 30 where canal = 'ubereats'");
    let ue = (await rentabilidadPorCanal(R())).find((c) => c.canal === "ubereats")!;
    expect(ue.comision_fuente).toBe("estimada");
    expect(ue.comision_centavos).toBe(630); // 30 % de $21,00 (precio de lista)
    let r = await resumenFinanciero(R());
    expect(r.resultado.estado).toBe("estimado");
    await tx((t) => crearLiquidacion(t, prop, { canal: "ubereats", desde: hoy(), hasta: hoy(), venta_bruta_centavos: 2100, comision_centavos: 600, retenciones_centavos: 21 }));
    ue = (await rentabilidadPorCanal(R())).find((c) => c.canal === "ubereats")!;
    expect(ue.comision_fuente).toBe("real");
    expect(ue.comision_centavos).toBe(600);
    r = await resumenFinanciero(R());
    expect(r.comisiones.reales_centavos).toBe(600);
    expect(r.comisiones.estimadas_centavos).toBe(0);
  });

  it("un costo de receta faltante deja el producto y el resultado como incompletos", async () => {
    const lote = await q1<{ id: string }>("select id from insumos where codigo='QUE'");
    await q("update pedido_items set costo_centavos = null where id = (select i.id from pedido_items i join pedidos p on p.id = i.pedido_id where p.estado = 'finalizado' and p.canal = 'mostrador' order by p.finalizado_en desc limit 1)");
    const r = await resumenFinanciero(R());
    expect(r.costo.pedidos_sin_costo).toBeGreaterThan(0);
    expect(r.resultado.estado).toBe("incompleto");
    expect(lote).not.toBeNull();
  });
});

describe("liquidación de plataformas", () => {
  it("el aporte de la plataforma a un descuento NO reduce el neto del local; el descuento del local sí", async () => {
    await q("update integraciones set comision_pct = 25 where canal = 'pedidosya'");
    const a = await externo("pedidosya", "aporte", { aporte: 300 });  // el cliente paga 18,00; la plataforma cubre 3,00
    const b = await externo("pedidosya", "local", { local: 200 });    // el local regala 2,00
    const l = await tx((t) => crearLiquidacion(t, prop, { canal: "pedidosya", desde: hoy(), hasta: hoy(), ids_externos: ["pedidosya-aporte"],
      venta_bruta_centavos: 2100, comision_centavos: 525, retenciones_centavos: 21, otros_cargos_centavos: 0 }));
    expect(l.pedidos).toBe(1); // liquidación PARCIAL: solo el pedido incluido en el reporte
    expect(l.neto_esperado_centavos).toBe(2100 - 525 - 21);
    expect(l.diferencias.venta_bruta_centavos).toBe(0);
    const l2 = await tx((t) => crearLiquidacion(t, prop, { canal: "pedidosya", desde: hoy(), hasta: hoy(), ids_externos: ["pedidosya-local"],
      venta_bruta_centavos: 2100, comision_centavos: 525, retenciones_centavos: 0 }));
    expect(l2.neto_esperado_centavos).toBe(2100 - 200 - 525);
    // ningún pedido se liquida dos veces; un id desconocido se rechaza sin crear nada
    await espera(tx((t) => crearLiquidacion(t, prop, { canal: "pedidosya", desde: hoy(), hasta: hoy(), ids_externos: ["pedidosya-aporte"], venta_bruta_centavos: 2100, comision_centavos: 1 })), "VALIDACION");
    await espera(tx((t) => crearLiquidacion(t, prop, { canal: "pedidosya", desde: hoy(), hasta: hoy(), ids_externos: ["no-existe"], venta_bruta_centavos: 1, comision_centavos: 1 })), "VALIDACION");
    void a; void b;
  });

  it("un reporte con venta bruta distinta deja la diferencia registrada para revisar", async () => {
    const c = await externo("pedidosya", "dif");
    const l = await tx((t) => crearLiquidacion(t, prop, { canal: "pedidosya", desde: hoy(), hasta: hoy(), ids_externos: ["pedidosya-dif"], venta_bruta_centavos: 2000, comision_centavos: 500 }));
    expect(l.diferencias.venta_bruta_centavos).toBe(-100);
    void c;
  });
});

describe("conciliación bancaria", () => {
  it("un movimiento bancario concilia UN solo pago o liquidación (sin doble registro)", async () => {
    const liq = await q1<{ id: string; neto_esperado_centavos: string }>("select id, neto_esperado_centavos from liquidaciones where canal='pedidosya' and estado='pendiente' order by creado_en limit 1");
    const neto = Number(liq!.neto_esperado_centavos);
    const csv = `fecha;referencia;descripcion;monto\n${hoy()};PY-LIQ-77;Pago PedidosYa;${(neto / 100).toFixed(2)}\n${hoy()};PY-LIQ-77;Pago PedidosYa;${(neto / 100).toFixed(2)}`;
    const imp = await tx((t) => importarExtracto(t, prop, "Banco Ficticio Uno", csv));
    expect(imp.nuevas).toBe(1); // fila idéntica repetida
    await tx((t) => registrarPagoLiquidacion(t, prop, liq!.id, { neto_recibido_centavos: neto, recibido_en: hoy(), referencia_bancaria: "PY-LIQ-77" }));
    const conc = await q("select id from movimientos_bancarios where conciliado_con = $1", [`liquidacion:${liq!.id}`]);
    expect(conc.length).toBe(1);
    // forzar un segundo movimiento con la misma conciliación está prohibido por la base
    await expect(q("insert into movimientos_bancarios(banco, fecha, referencia, monto_centavos, conciliado_con) values ('Banco Ficticio Uno', current_date, 'OTRA', 1, $1)", [`liquidacion:${liq!.id}`])).rejects.toThrow();
  });
});

describe("exportación CSV", () => {
  it("neutraliza fórmulas de hoja de cálculo y respeta el filtro de fechas", async () => {
    expect(celdaCsv("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(celdaCsv("+1")).toBe("'+1");
    expect(celdaCsv("@SUMA")).toBe("'@SUMA");
    expect(celdaCsv(-12.5)).toBe("-12.50");
    const csv = await exportarVentasCsv(R());
    const lineas = csv.trim().split("\n");
    expect(lineas[0]).toMatch(/^numero;fecha;canal;modalidad;/);
    expect(lineas.length).toBeGreaterThan(3);
    const vacio = await exportarVentasCsv({ desde: "2001-01-01", hasta: "2001-01-02" });
    expect(vacio.trim().split("\n").length).toBe(1);
  });
});
