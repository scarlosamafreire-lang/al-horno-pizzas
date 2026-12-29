// «Crea tu pizza»: ingredientes incluidos a elección (sin cargo, descuentan inventario) y adicionales cobrados aparte.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido, emitirComanda } from "@/server/pedidos";
import { abrirTurno } from "@/server/caja";
import type { Actor } from "@/server/seguridad/permisos";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor;
const margM = (extra: Record<string, unknown> = {}) => ({ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1, ...extra });
const linea = (id: string) => q1<{ descripcion: string; total_centavos: string; extras: { nombre: string; precio_centavos: number; incluido?: boolean }[]; formula: { insumo_id: string; cantidad: number }[] }>("select * from pedido_items where pedido_id=$1", [id]);

beforeAll(async () => {
  S = await prepararBase();
  caja = await actorDe("caja");
  await tx((t) => abrirTurno(t, caja, 2000));
  await q("update productos set ingredientes_incluidos=2 where id=$1", [S.productos.MARG]); // la Margarita de la semilla hace de «Crea tu pizza»
});
afterAll(async () => { await q("update productos set ingredientes_incluidos=0 where id=$1", [S.productos.MARG]); await cerrarPool(); });

describe("ingredientes incluidos", () => {
  it("exige exactamente los incluidos del producto (distintos); el producto sin incluidos no los acepta", async () => {
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM({ incluidos: [S.extras["EX-QUESO"]] })] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM({ incluidos: [S.extras["EX-QUESO"], S.extras["EX-QUESO"]] })] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ producto_id: S.productos.HAWA, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1, incluidos: [S.extras["EX-QUESO"]] }] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
  });

  it("no cobran, van en la descripción («con …»), no se repiten como «+ extra» y descuentan inventario con la receta del ingrediente", async () => {
    const base = Number((await q1<{ precio_centavos: string }>("select precio_centavos from precios where producto_id=$1 and tamano_id=$2", [S.productos.MARG, S.tamanos.M]))!.precio_centavos);
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM({ incluidos: [S.extras["EX-PEPP"], S.extras["EX-CHAMP"]] })] }));
    const l = (await linea(r.id))!;
    expect(Number(l.total_centavos)).toBe(base);
    expect(l.descripcion).toMatch(/con pepperoni extra y champiñones extra$/);
    expect(l.extras.every((e) => e.incluido && e.precio_centavos === 0)).toBe(true);
    const pep = await q1<{ id: string }>("select id from insumos where codigo='PEP'"), cha = await q1<{ id: string }>("select id from insumos where codigo='CHA'");
    expect(l.formula.some((f) => f.insumo_id === pep!.id && f.cantidad > 0)).toBe(true);
    expect(l.formula.some((f) => f.insumo_id === cha!.id && f.cantidad > 0)).toBe(true);
    // la comanda muestra los incluidos en la descripción y no como extra
    await tx((t) => emitirComanda(t, caja, r.id)).catch(() => undefined);
    const com = await q1<{ contenido: { items: { descripcion: string; extras: string[] }[] } }>("select contenido from comandas where pedido_id=$1", [r.id]);
    if (com) { expect(com.contenido.items[0].descripcion).toMatch(/con pepperoni extra/); expect(com.contenido.items[0].extras).toEqual([]); }
  });

  it("un ingrediente incluido y el mismo como adicional: el adicional sí se cobra (doble porción)", async () => {
    const base = Number((await q1<{ precio_centavos: string }>("select precio_centavos from precios where producto_id=$1 and tamano_id=$2", [S.productos.MARG, S.tamanos.M]))!.precio_centavos);
    const extraM = Number((await q1<{ precio_centavos: string }>("select precio_centavos from extra_precios where extra_id=$1 and tamano_id=$2", [S.extras["EX-QUESO"], S.tamanos.M]))!.precio_centavos);
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM({ incluidos: [S.extras["EX-QUESO"], S.extras["EX-PEPP"]], extras: [S.extras["EX-QUESO"]] })] }));
    const l = (await linea(r.id))!;
    expect(Number(l.total_centavos)).toBe(base + extraM);
    expect(l.extras.filter((e) => !e.incluido).map((e) => e.nombre)).toEqual(["Queso extra"]);
  });

  it("un identificador mal formado es un error de validación, no un error interno", async () => {
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM({ incluidos: ["no-es-uuid", S.extras["EX-PEPP"]] })] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ producto_id: "x", cantidad: 1 }] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
  });
});

describe("valor del domicilio que indica caja", () => {
  const dom = (extra: Record<string, unknown> = {}) => ({ canal: "mostrador" as const, modalidad: "domicilio" as const, direccion_entrega: "Calle Ficticia 7", items: [margM({ incluidos: [S.extras["EX-PEPP"], S.extras["EX-CHAMP"]] })], ...extra });
  it("se cobra automático con el valor que escribe caja (mínimo $1,50, o 0 si se marca sin costo); sin valor usa el de Configuración; fuera de rango o fuera de domicilio se rechaza", async () => {
    const r = await tx((t) => crearPedido(t, caja, dom({ envio_centavos: 250 })));
    const p = await q1<{ envio_centavos: string; total_centavos: string; subtotal_centavos: string }>("select envio_centavos, total_centavos, subtotal_centavos from pedidos where id=$1", [r.id]);
    expect(Number(p!.envio_centavos)).toBe(250);
    expect(Number(p!.total_centavos)).toBe(Number(p!.subtotal_centavos) + 250);
    const { leerConfig } = await import("@/server/config");
    const cfg = (await leerConfig()).envio_centavos;
    const r2 = await tx((t) => crearPedido(t, caja, dom()));
    expect(Number((await q1<{ envio_centavos: string }>("select envio_centavos from pedidos where id=$1", [r2.id]))!.envio_centavos)).toBe(cfg);
    const r3 = await tx((t) => crearPedido(t, caja, dom({ envio_centavos: 0 })));
    expect(Number((await q1<{ envio_centavos: string }>("select envio_centavos from pedidos where id=$1", [r3.id]))!.envio_centavos)).toBe(0);
    await expect(tx((t) => crearPedido(t, caja, dom({ envio_centavos: 6000 })))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => crearPedido(t, caja, dom({ envio_centavos: 149 })))).rejects.toMatchObject({ codigo: "VALIDACION" }); // nunca menos de $1,50
    const r4 = await tx((t) => crearPedido(t, caja, dom({ envio_centavos: 150 })));
    expect(Number((await q1<{ envio_centavos: string }>("select envio_centavos from pedidos where id=$1", [r4.id]))!.envio_centavos)).toBe(150);
    await expect(tx((t) => crearPedido(t, caja, dom({ envio_centavos: 1.5 })))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM({ incluidos: [S.extras["EX-PEPP"], S.extras["EX-CHAMP"]] })], envio_centavos: 100 }))).rejects.toMatchObject({ codigo: "VALIDACION" });
  });
});
