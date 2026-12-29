// Ficha de producto como en Contífico: código auxiliar, código de barras, unidad, IVA y «se muestra en Vender».
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q1 } from "@/server/db";
import { guardarProducto, catalogoConDisponibilidad } from "@/server/menu";
import { vistaPrevia, confirmar } from "@/server/importacion";
import type { Actor } from "@/server/seguridad/permisos";

let prop: Actor, caja: Actor, cat: string;
beforeAll(async () => {
  await prepararBase();
  [prop, caja] = await Promise.all([actorDe("propietaria"), actorDe("caja")]);
  cat = (await q1<{ id: string }>("select id from categorias where tipo='bebida' limit 1"))!.id;
});
afterAll(cerrarPool);

const base = (codigo: string, extra: Record<string, unknown> = {}) => ({ codigo, nombre: `Bebida ${codigo}`, categoria_id: cat, usa_tamano: false, usa_masa: false, admite_extras: false, activo: true,
  precios: [{ tamano_id: null, precio_centavos: 100 }], ...extra });

describe("ficha de producto", () => {
  it("guarda código auxiliar, código de barras, unidad, IVA y visibilidad en Vender; el catálogo los devuelve", async () => {
    const id = await tx((t) => guardarProducto(t, prop, base("BB-PRUEBA1", { codigo_auxiliar: "002", codigo_barras: "7861234567890", unidad: "Botella", iva_codigo: "0", mostrar_pos: false })));
    const p = (await catalogoConDisponibilidad()).productos.find((x) => x.id === id)!;
    expect(p).toMatchObject({ codigo_auxiliar: "002", codigo_barras: "7861234567890", unidad: "botella", iva_codigo: "0", mostrar_pos: false });
    const aud = await q1<{ datos: { iva_codigo: string; mostrar_pos: boolean } }>("select datos from bitacora where entidad_id=$1 order by id desc limit 1", [id]);
    expect(aud!.datos).toMatchObject({ iva_codigo: "0", mostrar_pos: false });
  });

  it("no repite código auxiliar (sin distinguir mayúsculas) ni código de barras; rechaza IVA no vigente", async () => {
    await expect(tx((t) => guardarProducto(t, prop, base("BB-PRUEBA2", { codigo_auxiliar: "002" })))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    await expect(tx((t) => guardarProducto(t, prop, base("BB-PRUEBA2", { codigo_barras: "7861234567890" })))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    await expect(tx((t) => guardarProducto(t, prop, base("BB-PRUEBA2", { iva_codigo: "2" })))).rejects.toMatchObject({ codigo: "VALIDACION" }); // 12 %: ya no vigente
    await expect(tx((t) => guardarProducto(t, prop, base("BB-PRUEBA2", { codigo_barras: "a b" })))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => guardarProducto(t, caja, base("BB-PRUEBA2")))).rejects.toMatchObject({ codigo: "PROHIBIDO" });
  });

  it("la carga de datos del menú acepta código auxiliar, unidad, IVA y visibilidad; vacíos = unidad, 15 % y visible", async () => {
    const csv = "origen;codigo;nombre;categoria;tipo_categoria;descripcion;tamano;precio_usd;usa_masa;admite_extras;codigo_auxiliar;unidad;iva;mostrar_pos\n"
      + "demo;BB-IMP-CT1;Agua importada demo;Bebidas importadas;bebida;;;0,75;no;no;CT-002;botella;exento;no\n"
      + "demo;BB-IMP-CT2;Cola importada demo;Bebidas importadas;bebida;;;1,00;no;no;;;;\n";
    const v = await vistaPrevia(prop, "menu", csv);
    expect(v.puede_confirmar, JSON.stringify(v.filas.flatMap((f) => f.problemas))).toBe(true);
    await tx((t) => confirmar(t, prop, "menu", csv, v.sha256));
    const a = await q1<Record<string, unknown>>("select codigo_auxiliar, unidad, iva_codigo, mostrar_pos from productos where codigo='BB-IMP-CT1'");
    const b = await q1<Record<string, unknown>>("select codigo_auxiliar, unidad, iva_codigo, mostrar_pos from productos where codigo='BB-IMP-CT2'");
    expect(a).toMatchObject({ codigo_auxiliar: "CT-002", unidad: "botella", iva_codigo: "7", mostrar_pos: false });
    expect(b).toMatchObject({ codigo_auxiliar: null, unidad: "unidad", iva_codigo: "4", mostrar_pos: true });
    const mal = await vistaPrevia(prop, "menu", csv.replace(";exento;no", ";12;quizas").replace("BB-IMP-CT", "BB-IMP-MX"));
    expect(mal.filas[0].problemas.join(" ")).toMatch(/IVA[\s\S]*Vender/);
  });
});

describe("servicio o cargo (no descuenta inventario)", () => {
  it("domicilio o caja cobrada: se vende sin receta y no mueve el kardex; el resto sigue exigiendo receta", async () => {
    const { crearPedido } = await import("@/server/pedidos");
    const { abrirTurno } = await import("@/server/caja");
    await tx((t) => abrirTurno(t, caja, 1000)).catch(() => undefined);
    const comp = (await q1<{ id: string }>("select id from categorias where tipo='complemento' limit 1"))!.id;
    const cargo = await tx((t) => guardarProducto(t, prop, { codigo: "SV-DOMICILIO-T", nombre: "Domicilio prueba", categoria_id: comp, usa_tamano: false, usa_masa: false, admite_extras: false, activo: true,
      precios: [{ tamano_id: null, precio_centavos: 199 }], sin_inventario: true, codigo_auxiliar: "PZ0158-T" }));
    const sinReceta = await tx((t) => guardarProducto(t, prop, { codigo: "SV-NORMAL-T", nombre: "Producto sin receta prueba", categoria_id: comp, usa_tamano: false, usa_masa: false, admite_extras: false, activo: true,
      precios: [{ tamano_id: null, precio_centavos: 100 }] }));
    const kardexAntes = Number((await q1<{ n: string }>("select count(*) n from kardex"))!.n);
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "domicilio", direccion_entrega: "Calle Ficticia 3", items: [{ producto_id: cargo, tamano_id: null, masa_id: null, cantidad: 1 }] }));
    expect(r.id).toBeTruthy();
    expect(Number((await q1<{ n: string }>("select count(*) n from kardex"))!.n)).toBe(kardexAntes);
    expect((await catalogoConDisponibilidad()).productos.find((x) => x.id === cargo)!.variantes[0].formula_pendiente).toBe(false);
    await expect(tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ producto_id: sinReceta, tamano_id: null, masa_id: null, cantidad: 1 }] }))).rejects.toMatchObject({ codigo: "VALIDACION" });
  });
});
