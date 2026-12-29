// Buscador de clientes (Vender y factura) y registro del comprador al facturar.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido } from "@/server/pedidos";
import { abrirTurno, cobrar } from "@/server/caja";
import { crearFactura } from "@/server/fiscal/emision";
import { buscarClientes, guardarCliente, registrarComprador } from "@/server/crm";
import type { Actor } from "@/server/seguridad/permisos";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor, cocina: Actor;
const margM = () => ({ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1 });

async function pedidoCobrado(cliente_id?: string) {
  const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", cliente_id: cliente_id ?? null, items: [margM()] }));
  await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1050, recibido_centavos: 1050 }));
  return r.id;
}

beforeAll(async () => {
  S = await prepararBase();
  [caja, cocina] = await Promise.all([actorDe("caja"), actorDe("cocina")]);
  await tx((t) => abrirTurno(t, caja, 2000));
  await tx((t) => guardarCliente(t, caja, { nombre: "Lucía Buscable Demo", telefono: "+593991112233", email: "lucia@demo.alhorno.test", tipo_identificacion: "cedula", identificacion: "1710034065", direccion: "Calle Ficticia 1", notas: "Prefiere masa delgada" }));
});
afterAll(cerrarPool);

describe("buscador de clientes", () => {
  it("encuentra por nombre, teléfono (con o sin prefijo y espacios), cédula y correo; nada con menos de 2 caracteres", async () => {
    for (const t of ["lucía buscable", "0991112233".slice(1), "99 111 2233", "+593991112233", "1710034065", "lucia@demo"]) {
      const r = await buscarClientes(t);
      expect(r.map((c) => c.nombre), t).toContain("Lucía Buscable Demo");
    }
    expect(await buscarClientes("l")).toEqual([]);
    expect(await buscarClientes("%")).toEqual([]); // comodines escapados: no devuelve todo
    const r = await buscarClientes("1710034065");
    expect(r[0]).toMatchObject({ tipo_identificacion: "cedula", identificacion: "1710034065", direccion: "Calle Ficticia 1" });
  });
});

describe("comprador de la factura", () => {
  it("crea el cliente nuevo y enlaza el pedido; una segunda factura no lo duplica", async () => {
    const comprador = { tipo: "ruc", identificacion: "1710034065001", razon_social: "Empresa Ficticia Demo S.A.", direccion: "Av. Demo 123", email: "compras@empresa.demo.test" };
    const p1 = await pedidoCobrado();
    await tx(async (t) => { await crearFactura(t, caja, p1, comprador as never); await registrarComprador(t, caja, p1, comprador); });
    const c = await q1<{ id: string; nombre: string; email: string }>("select id, nombre, email from clientes where identificacion='1710034065001'");
    expect(c).toMatchObject({ nombre: "Empresa Ficticia Demo S.A.", email: "compras@empresa.demo.test" });
    expect((await q1<{ cliente_id: string }>("select cliente_id from pedidos where id=$1", [p1]))!.cliente_id).toBe(c!.id);
    const p2 = await pedidoCobrado();
    await tx(async (t) => { await crearFactura(t, caja, p2, comprador as never); await registrarComprador(t, caja, p2, comprador); });
    expect(Number((await q1<{ n: string }>("select count(*) n from clientes where identificacion='1710034065001'"))!.n)).toBe(1);
    expect(Number((await q1<{ n: string }>("select count(*) n from bitacora where accion like 'crm.cliente%desde_factura' and entidad_id=$1", [c!.id]))!.n)).toBe(2);
  });

  it("completa un cliente existente sin borrar su teléfono, notas ni el cliente ya enlazado al pedido", async () => {
    const lucia = (await buscarClientes("1710034065"))[0];
    const p = await pedidoCobrado(lucia.id);
    const comprador = { tipo: "cedula", identificacion: "1710034065", razon_social: "Lucía Buscable Demo", direccion: "", email: "" };
    await tx(async (t) => { await crearFactura(t, caja, p, comprador as never); await registrarComprador(t, caja, p, comprador); });
    const c = await q1<{ telefono: string; notas: string; direccion: string; email: string }>("select telefono, notas, direccion, email from clientes where id=$1", [lucia.id]);
    expect(c).toMatchObject({ telefono: "+593991112233", notas: "Prefiere masa delgada", direccion: "Calle Ficticia 1", email: "lucia@demo.alhorno.test" });
  });

  it("consumidor final, datos incompletos o un rol sin permiso de clientes: no crea nada", async () => {
    const antes = Number((await q1<{ n: string }>("select count(*) n from clientes"))!.n);
    const p = await pedidoCobrado();
    expect(await tx((t) => registrarComprador(t, caja, p, { tipo: "consumidor_final" }))).toBeNull();
    expect(await tx((t) => registrarComprador(t, caja, p, { tipo: "cedula", identificacion: "", razon_social: "X Y" }))).toBeNull();
    expect(await tx((t) => registrarComprador(t, cocina, p, { tipo: "cedula", identificacion: "0102030400", razon_social: "Sin Permiso Demo" }))).toBeNull();
    expect(Number((await q1<{ n: string }>("select count(*) n from clientes"))!.n)).toBe(antes);
    await q("select 1"); // la conexión sigue sana
  });
});

describe("ficha de persona (como en Contífico)", () => {
  it("editar solo algunos campos NO borra los demás (dirección, identificación, notas, teléfono)", async () => {
    const id = await tx((t) => guardarCliente(t, caja, { nombre: "Persona Completa Demo", telefono: "0987654321", tipo_identificacion: "cedula", identificacion: "0102030400",
      direccion: "Av. Ficticia 5", notas: "Cliente frecuente", nombre_comercial: "Completa Demo", es_extranjero: false }));
    await tx((t) => guardarCliente(t, caja, { id, nombre: "Persona Completa Demo (editada)", email: "completa@demo.alhorno.test" }));
    const c = await q1<Record<string, unknown>>("select nombre, telefono, identificacion, direccion, notas, nombre_comercial, email from clientes where id=$1", [id]);
    expect(c).toMatchObject({ nombre: "Persona Completa Demo (editada)", telefono: "0987654321", identificacion: "0102030400", direccion: "Av. Ficticia 5", notas: "Cliente frecuente", nombre_comercial: "Completa Demo", email: "completa@demo.alhorno.test" });
  });

  it("valida cédula, RUC, RUC adicional, persona jurídica con RUC y no repite identificación ni teléfono", async () => {
    await expect(tx((t) => guardarCliente(t, caja, { nombre: "Cédula Mala", tipo_identificacion: "cedula", identificacion: "1710034066" }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => guardarCliente(t, caja, { nombre: "RUC Malo", tipo_identificacion: "ruc", identificacion: "1710034065000" }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => guardarCliente(t, caja, { nombre: "Jurídica Sin RUC", tipo_persona: "juridica", tipo_identificacion: "cedula", identificacion: "0102030400" }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => guardarCliente(t, caja, { nombre: "RUC Adicional Malo", tipo_identificacion: "cedula", identificacion: "1710034065", ruc_adicional: "1234567890001" }))).rejects.toMatchObject({ codigo: "VALIDACION" });
    await expect(tx((t) => guardarCliente(t, caja, { nombre: "Repetida", tipo_identificacion: "cedula", identificacion: "0102030400" }))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    await expect(tx((t) => guardarCliente(t, caja, { nombre: "Teléfono Repetido", telefono: "098 765 4321" }))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    await expect(tx((t) => guardarCliente(t, cocina, { nombre: "Sin Permiso" }))).rejects.toMatchObject({ codigo: "PROHIBIDO" });
    const j = await tx((t) => guardarCliente(t, caja, { nombre: "Empresa Jurídica Demo S.A.", tipo_persona: "juridica", tipo_identificacion: "ruc", identificacion: "0102030400001", nombre_comercial: "Jurídica Demo" }));
    expect(await q1("select tipo_persona, identificacion from clientes where id=$1", [j])).toMatchObject({ tipo_persona: "juridica", identificacion: "0102030400001" });
  });

  it("una identificación «por revisar» (importada inválida) se corrige y pierde la marca", async () => {
    const r = await q1<{ id: string }>("insert into clientes(nombre, tipo_identificacion, identificacion, identificacion_por_revisar, origen) values ('Importada Mala Demo','cedula','1710034066',true,'contifico') returning id");
    await tx((t) => guardarCliente(t, caja, { id: r!.id, nombre: "Importada Mala Demo", tipo_identificacion: "cedula", identificacion: "0912345675" }));
    expect(await q1("select identificacion, identificacion_por_revisar from clientes where id=$1", [r!.id])).toMatchObject({ identificacion: "0912345675", identificacion_por_revisar: false });
  });

  it("la lista filtra en el servidor por nombre comercial, identificación y teléfono", async () => {
    const { clientesConMetricas } = await import("@/server/crm");
    expect((await clientesConMetricas(undefined, "Jurídica Demo")).map((c) => (c as { nombre: string }).nombre)).toContain("Empresa Jurídica Demo S.A.");
    expect((await clientesConMetricas(undefined, "0102030400")).map((c) => (c as { nombre: string }).nombre)).toContain("Persona Completa Demo (editada)");
    expect((await clientesConMetricas(undefined, "987 654")).length).toBeGreaterThan(0);
  });
});
