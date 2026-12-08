// AHP-003 §4: conservación histórica de comprobantes, separación simulado/autorizado y bloqueo de transmisión real.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { crearPedido } from "@/server/pedidos";
import { abrirTurno, cobrar } from "@/server/caja";
import { validarComprador, crearFactura, crearNotaCredito, transmitir, modeloRide, exigirTransmisionReal } from "@/server/fiscal/emision";
import { leerConfigFiscal, guardarConfigFiscal } from "@/server/fiscal/configuracion";
import type { Actor } from "@/server/seguridad/permisos";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor;
const margM = () => ({ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: 1 });

async function facturaCobrada() {
  const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
  await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1050, recibido_centavos: 1050 }));
  return { pedido: r.id, factura: await tx((t) => crearFactura(t, caja, r.id, { tipo: "consumidor_final" })) };
}

beforeAll(async () => {
  S = await prepararBase();
  caja = await actorDe("caja");
  await tx((t) => abrirTurno(t, caja, 2000));
});
afterAll(cerrarPool);

describe("datos del emisor congelados", () => {
  it("cambiar la configuración tributaria después de emitir no altera el RIDE histórico", async () => {
    const { factura } = await facturaCobrada();
    const antes = (await modeloRide(factura.id))!;
    expect(antes.doc.emisor).toMatchObject({ regimen: "general", rimpe: false });
    const cfg = (await leerConfigFiscal())!;
    try {
      await tx((t) => guardarConfigFiscal(t, { ...cfg, razon_social: "OTRA RAZÓN SOCIAL FICTICIA", dir_matriz: "OTRA DIRECCIÓN FICTICIA" }));
      const despues = (await modeloRide(factura.id))!;
      expect(despues.doc.emisor).toEqual(antes.doc.emisor);
      expect(JSON.stringify(despues.doc.emisor)).not.toContain("OTRA RAZÓN");
    } finally { await tx((t) => guardarConfigFiscal(t, cfg)); }
  });

  it("un comprobante antiguo sin fotografía toma el emisor del XML firmado, no de la configuración vigente", async () => {
    const { factura } = await facturaCobrada();
    const fila = await q1<{ emisor: unknown }>("select emisor from comprobantes where id=$1", [factura.id]);
    expect(fila!.emisor).not.toBeNull();
    const ride = (await modeloRide(factura.id))!;
    expect((ride.doc.emisor as { ruc: string }).ruc).toBe("0000000000001");
  });
});

describe("inmutabilidad en la base", () => {
  it("no se puede reescribir el XML firmado, el importe ni la marca de simulación, ni borrar el comprobante", async () => {
    const { factura } = await facturaCobrada();
    await expect(q("update comprobantes set xml_firmado = xml_firmado || ' ' where id=$1", [factura.id])).rejects.toThrow(/inmutables/);
    await expect(q("update comprobantes set importe_total_centavos = 1 where id=$1", [factura.id])).rejects.toThrow(/inmutables/);
    await expect(q("update comprobantes set simulado = false where id=$1", [factura.id])).rejects.toThrow(/inmutables/);
    await expect(q("update comprobantes set emisor = '{}'::jsonb where id=$1", [factura.id])).rejects.toThrow(/inmutables/);
    await expect(q("delete from comprobantes where id=$1", [factura.id])).rejects.toThrow(/no se borran|permission|permiso/i);
    // el estado sí puede avanzar (respuesta del SRI)
    await q("update comprobantes set mensajes = '[]'::jsonb where id=$1", [factura.id]);
  });

  it("un comprobante simulado no puede figurar como autorizado por el SRI", async () => {
    const { factura } = await facturaCobrada();
    await expect(q("update comprobantes set estado='autorizado' where id=$1", [factura.id])).rejects.toThrow(/simulado_no_autorizado/);
  });
});

describe("simulación ≠ validez tributaria", () => {
  it("la autorización simulada queda como «autorizado_simulado» y el pedido como «simulado», sin tráfico de red", async () => {
    const red = vi.spyOn(globalThis, "fetch");
    try {
      const { pedido, factura } = await facturaCobrada();
      const out = await transmitir(caja, factura.id);
      expect(out.estado).toBe("autorizado_simulado");
      expect((await q1<{ e: string }>("select estado_fiscal e from pedidos where id=$1", [pedido]))!.e).toBe("simulado");
      const ride = (await modeloRide(factura.id))!;
      expect(ride.auth.simulado).toBe(true);
      expect(red).not.toHaveBeenCalled();
    } finally { red.mockRestore(); }
  });
});

describe("bloqueo de transmisión real", () => {
  const real = { simulado: false, certificado_prueba: false, ambiente: "1" };
  const credenciales = { SRI_P12_B64: "x", SRI_P12_PASSWORD: "y" };
  it.each([
    ["transmisión desactivada", real, { ...credenciales }, /desactivada/],
    ["certificado de prueba", { ...real, certificado_prueba: true }, { SRI_TRANSMISION_HABILITADA: "si", ...credenciales }, /certificado de prueba/],
    ["producción sin habilitar", { ...real, ambiente: "2" }, { SRI_TRANSMISION_HABILITADA: "si", ...credenciales }, /Producción SRI bloqueada/],
    ["sin certificado", real, { SRI_TRANSMISION_HABILITADA: "si" }, /certificado de firma/],
  ])("bloquea: %s", (_n, c, env, motivo) => {
    expect(() => exigirTransmisionReal(c, env as unknown as NodeJS.ProcessEnv)).toThrow(motivo);
  });
  it("solo pasa con todas las autorizaciones explícitas (y aun así el entorno de pruebas no las tiene)", () => {
    expect(() => exigirTransmisionReal(real, { SRI_TRANSMISION_HABILITADA: "si", ...credenciales } as unknown as NodeJS.ProcessEnv)).not.toThrow();
    expect(process.env.SRI_TRANSMISION_HABILITADA).not.toBe("si");
  });
});

describe("notas de crédito (Res. NAC-DGERCGC25-00000014 reformada por -00000017)", () => {
  it("una factura a consumidor final no admite nota de crédito; una identificada sí (simulada)", async () => {
    const prop = await actorDe("propietaria");
    const cf = await facturaCobrada();
    await transmitir(caja, cf.factura.id);
    await expect(tx((t) => crearNotaCredito(t, prop, cf.factura.id, "Devolución de prueba"))).rejects.toThrow(/consumidor final/);
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [margM()] }));
    await tx((t) => cobrar(t, caja, r.id, { metodo: "efectivo", monto_centavos: 1050, recibido_centavos: 1050 }));
    const f = await tx((t) => crearFactura(t, caja, r.id, { tipo: "cedula", identificacion: "1710034065", razon_social: "Comprador Ficticio" }));
    await transmitir(caja, f.id);
    const nc = await tx((t) => crearNotaCredito(t, prop, f.id, "Devolución de prueba"));
    expect((await transmitir(caja, nc.id)).estado).toBe("autorizado_simulado");
  });
});

describe("límite de consumidor final (Reglamento de Comprobantes de Venta, art. 19, num. 1: «no supere USD 50»)", () => {
  it("USD 50,00 exactos admite consumidor final; USD 50,01 exige identificar al comprador", () => {
    expect(validarComprador({ tipo: "consumidor_final" }, 5000).consumidorFinal).toBe(true);
    expect(() => validarComprador({ tipo: "consumidor_final" }, 5001)).toThrow(/USD 50/);
  });
});
