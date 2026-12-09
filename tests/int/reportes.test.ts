// AHP-004 §6-§7: cada reporte se genera con datos reales de la base de pruebas, cuadra con la fuente y se exporta.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inflateRawSync } from "node:zlib";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q1 } from "@/server/db";
import { crearPedido, avanzarCocina, cerrarPedido } from "@/server/pedidos";
import { abrirTurno, cobrar } from "@/server/caja";
import { CATALOGO, generarReporte } from "@/server/reportes";
import { exportar } from "@/server/exportar-reporte";
import type { Actor } from "@/server/seguridad/permisos";

let S: Awaited<ReturnType<typeof prepararBase>>;
let caja: Actor;
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const F = () => ({ desde: hoy(), hasta: hoy() });

/** Lee una entrada de un ZIP (deflate) por nombre, sin dependencias. */
function leerZip(buf: Buffer, nombre: string) {
  let o = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = buf.readUInt16LE(o + 10); o = buf.readUInt32LE(o + 16);
  for (let i = 0; i < n; i++) {
    const largoN = buf.readUInt16LE(o + 28), extra = buf.readUInt16LE(o + 30), com = buf.readUInt16LE(o + 32);
    const nom = buf.subarray(o + 46, o + 46 + largoN).toString();
    if (nom === nombre) {
      const loc = buf.readUInt32LE(o + 42), tam = buf.readUInt32LE(o + 20);
      const ini = loc + 30 + buf.readUInt16LE(loc + 26) + buf.readUInt16LE(loc + 28);
      return inflateRawSync(buf.subarray(ini, ini + tam)).toString("utf8");
    }
    o += 46 + largoN + extra + com;
  }
  return null;
}

beforeAll(async () => {
  S = await prepararBase();
  caja = await actorDe("caja");
  await tx((t) => abrirTurno(t, caja, 2000));
  const cocina = await actorDe("cocina"), despacho = await actorDe("despacho");
  for (const [metodo, cant] of [["efectivo", 1], ["tarjeta", 2]] as const) {
    const r = await tx((t) => crearPedido(t, caja, { canal: "mostrador", modalidad: "para_llevar", items: [{ producto_id: S.productos.MARG, tamano_id: S.tamanos.M, masa_id: S.masas.TRAD, cantidad: cant }] }));
    const total = Number((await q1<{ t: string }>("select total_centavos t from pedidos where id=$1", [r.id]))!.t);
    await tx((t) => cobrar(t, caja, r.id, { metodo, monto_centavos: total }));
    await tx((t) => avanzarCocina(t, cocina, r.id, "en_horno"));
    await tx((t) => avanzarCocina(t, cocina, r.id, "listo"));
    await tx((t) => cerrarPedido(t, despacho, r.id, "entregar_mostrador"));
  }
});
afterAll(cerrarPool);

describe("centro de reportes", () => {
  it("todos los reportes del catálogo se generan sin error", async () => {
    for (const c of CATALOGO) {
      const r = await generarReporte(c.id, F());
      expect(r.columnas.length, c.id).toBeGreaterThan(0);
      expect(["completo", "incompleto", "estimado"]).toContain(r.estado);
    }
  });

  it("las ventas cuadran con los pedidos entregados y los filtros se aplican", async () => {
    const real = await q1<{ n: string; t: string }>("select count(*) n, sum(total_centavos) t from pedidos where estado='finalizado'");
    const r = await generarReporte("ventas_periodo", F());
    const fila = r.filas.find((f) => !f._total)!;
    expect(Number(fila.pedidos)).toBe(Number(real!.n));
    expect(Number(fila.total)).toBe(Number(real!.t));
    const tarjeta = await generarReporte("ventas_periodo", { ...F(), metodo: "tarjeta" });
    expect(Number(tarjeta.filas[0].pedidos)).toBe(1);
    expect(tarjeta.filtros_aplicados).toContain("forma de pago");
    const inv = await generarReporte("inventario", { ...F(), canal: "whatsapp" });
    expect(inv.filtros_no_aplican).toContain("canal");
    const prod = await generarReporte("ventas_producto", F());
    expect(Number(prod.filas.find((f) => !f._total)!.unidades)).toBe(3);
  });

  it("la inteligencia financiera no inventa: sin comisión ni gastos cargados lo dice", async () => {
    const r = await generarReporte("estado_resultados", F());
    const resultado = r.filas.find((f) => String(f.concepto).startsWith("Resultado operativo"))!;
    expect(["Estimado", "Incompleto"]).toContain(resultado.fuente);
    expect(r.notas.join(" ")).toMatch(/no es un resultado contable|no reemplaza la contabilidad/i);
  });

  it("exporta Excel, PDF y CSV con filtros, fecha, responsable y marca de demostración", async () => {
    const r = await generarReporte("ventas_producto", F());
    const x = exportar(r, "xlsx", "del hoy al hoy", "Admin Demo");
    expect(x.cuerpo.subarray(0, 2).toString()).toBe("PK");
    const hoja = leerZip(x.cuerpo, "xl/worksheets/sheet1.xml")!;
    expect(hoja).toContain("DEMOSTRACIÓN");
    expect(hoja).toContain("Responsable: Admin Demo");
    expect(hoja).toMatch(/<c r="F\d+"><v>[\d.]+<\/v><\/c>/); // importes como número, no texto
    expect(leerZip(x.cuerpo, "xl/workbook.xml")).toContain("Ventas por producto");
    const p = exportar(r, "pdf", "del hoy al hoy", "Admin Demo");
    expect(p.cuerpo.subarray(0, 5).toString()).toBe("%PDF-");
    expect(p.cuerpo.toString("latin1")).toContain("DEMOSTRACI");
    const c = exportar({ ...r, filas: [{ producto: "=HYPERLINK(\"x\")", unidades: 1 }] }, "csv", "f", "Admin Demo");
    expect(c.cuerpo.toString()).not.toMatch(/;=HYPERLINK|^=HYPERLINK/m);
  });
});
