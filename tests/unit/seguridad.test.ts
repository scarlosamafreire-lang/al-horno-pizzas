// Pruebas unitarias: firmas de webhooks, matriz de permisos y pasos del Tracker por modalidad.
import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { validarFirmaMeta } from "@/server/canales/whatsapp";
import { firmaUber, validarFirmaUber, validarTokenPedidosYa } from "@/server/canales/marketplaces";
import { MATRIZ, PERMISOS, puede, BOT_WHATSAPP, integracion, type Actor } from "@/server/seguridad/permisos";
import { construirPasos } from "@/server/tracker";

describe("firmas de webhooks", () => {
  const cuerpo = JSON.stringify({ entry: [{ id: "1" }] });
  it("Meta (X-Hub-Signature-256): acepta la firma correcta y rechaza cuerpo alterado, prefijo ausente o secreto vacío", () => {
    const f = "sha256=" + createHmac("sha256", "secreto-prueba").update(cuerpo).digest("hex");
    expect(validarFirmaMeta(cuerpo, f, "secreto-prueba")).toBe(true);
    expect(validarFirmaMeta(cuerpo + " ", f, "secreto-prueba")).toBe(false);
    expect(validarFirmaMeta(cuerpo, f.slice(7), "secreto-prueba")).toBe(false);
    expect(validarFirmaMeta(cuerpo, f, "")).toBe(false);
    expect(validarFirmaMeta(cuerpo, null, "secreto-prueba")).toBe(false);
  });
  it("Uber (X-Uber-Signature HMAC-SHA256 hex) y PedidosYa (Bearer provisional)", () => {
    const f = firmaUber(cuerpo, "s");
    expect(validarFirmaUber(cuerpo, f, "s")).toBe(true);
    expect(validarFirmaUber(cuerpo, f.toUpperCase(), "s")).toBe(true);
    expect(validarFirmaUber(cuerpo, f, "otro")).toBe(false);
    expect(validarFirmaUber(cuerpo, "", "s")).toBe(false);
    expect(validarTokenPedidosYa("Bearer abc123", "abc123")).toBe(true);
    expect(validarTokenPedidosYa("Bearer abc124", "abc123")).toBe(false);
    expect(validarTokenPedidosYa("abc123", "abc123")).toBe(false);
    expect(validarTokenPedidosYa("Bearer ", "")).toBe(false);
  });
});

describe("matriz de permisos (mínimo privilegio)", () => {
  const a = (rol: Actor["rol"], extra: Partial<Actor> = {}): Actor => ({ usuarioId: "u", nombre: "x", rol, tipo: "usuario", ...extra });
  it("cada rol solo tiene permisos conocidos y la propietaria los tiene todos", () => {
    for (const ps of Object.values(MATRIZ)) for (const p of ps) expect(PERMISOS).toContain(p);
    expect([...MATRIZ.propietaria].sort()).toEqual([...PERMISOS].sort());
  });
  it("separación de funciones", () => {
    expect(puede(a("cocina"), "caja.verificar_transferencias")).toBe(false);
    expect(puede(a("cocina"), "pos.vender")).toBe(false);
    expect(puede(a("despacho"), "facturacion.emitir")).toBe(false);
    expect(puede(a("caja"), "recetas.gestionar")).toBe(false);
    expect(puede(a("caja"), "usuarios.gestionar")).toBe(false);
    expect(puede(a("administracion"), "recetas.gestionar")).toBe(false);
    expect(puede(a("administracion", { delegadoRecetas: true }), "recetas.gestionar")).toBe(true);
    expect(puede(a("caja", { delegadoRecetas: true }), "recetas.gestionar")).toBe(false);
    expect(puede(a("administracion"), "facturacion.configurar")).toBe(false);
    expect(puede(BOT_WHATSAPP, "caja.verificar_transferencias")).toBe(false);
    expect(puede(integracion("ubereats"), "pedidos.gestionar")).toBe(false);
  });
  it("consulta es de solo lectura", () => {
    for (const p of MATRIZ.consulta) expect(p).toMatch(/\.ver$/);
  });
});

describe("Tracker: final distinto por modalidad", () => {
  const base = { numero: 7, canal: "mostrador", estado_pago: "pagado", cierre: null, creado_en: new Date(), comanda_emitida_en: new Date(), horno_en: null, listo_en: null, despachado_en: null,
    finalizado_en: null, cancelado_en: null, eta_min: 10, eta_max: 20, mesa: "3", hora_pactada: null, id: "x" };
  const fin = (modalidad: string) => construirPasos({ ...base, modalidad, estado: "finalizado" }, true).at(-1)!.titulo;
  it("entregado en mostrador, servido, retirado y entregado a domicilio", () => {
    expect(fin("para_llevar")).toBe("Entregado en mostrador");
    expect(fin("servir")).toBe("Servido en mesa");
    expect(fin("retirar")).toBe("Retirado");
    expect(fin("domicilio")).toBe("Entregado");
    expect(construirPasos({ ...base, modalidad: "domicilio", estado: "en_camino" }, true).find((p) => p.estado === "actual")!.clave).toBe("en_camino");
    expect(construirPasos({ ...base, modalidad: "para_llevar", estado: "en_camino" }, true).some((p) => p.clave === "en_camino")).toBe(false);
  });
  it("WhatsApp muestra el paso de pago y no avanza sin verificación", () => {
    const p = construirPasos({ ...base, canal: "whatsapp", modalidad: "retirar", estado: "pendiente_pago", estado_pago: "por_verificar", comanda_emitida_en: null }, true);
    expect(p.find((x) => x.estado === "actual")!.clave).toBe("pago");
    expect(p.find((x) => x.clave === "pago")!.detalle).toMatch(/Verificando/);
  });
});
