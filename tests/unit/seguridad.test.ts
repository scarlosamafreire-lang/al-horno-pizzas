// Pruebas unitarias: firmas de webhooks, matriz de permisos y pasos del Tracker por modalidad.
import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { validarFirmaMeta } from "@/server/canales/whatsapp";
import { firmaUber, validarFirmaUber, validarTokenPedidosYa } from "@/server/canales/marketplaces";
import { MATRIZ, PERMISOS, puede, BOT_WHATSAPP, integracion, type Actor } from "@/server/seguridad/permisos";
import { construirPasos, calcularTiempo } from "@/server/tracker";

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

describe("cronómetro 10–20 min y demoras", () => {
  const t0 = new Date("2026-12-08T18:00:00Z");
  const en = (min: number) => new Date(t0.getTime() + min * 60_000);
  it("informa transcurrido, hora estimada y retraso sin cambiar el estado", () => {
    const p = { comanda_emitida_en: t0, eta_min: 10, eta_max: 20, estado: "en_preparacion" };
    expect(calcularTiempo(p, en(12))).toMatchObject({ transcurrido_min: 12, retrasado: false, estimado_listo: en(20).toISOString() });
    expect(calcularTiempo(p, en(21))).toMatchObject({ transcurrido_min: 21, retrasado: true });
    expect(p.estado).toBe("en_preparacion"); // el reloj nunca avanza el pedido
    expect(calcularTiempo({ ...p, estado: "listo" }, en(40))!.retrasado).toBe(false); // ya no cuenta como demora en cocina
    expect(calcularTiempo({ ...p, comanda_emitida_en: null }, en(5))).toBeNull(); // sin comanda no hay reloj (WhatsApp sin pago)
  });
});

describe("ticket interno y precuenta", () => {
  it("llevan la leyenda SIN VALIDEZ TRIBUTARIA, remiten a la factura y la copia se marca", async () => {
    const { textoTicket } = await import("@/server/impresion");
    const p = { numero: 41, canal: "mostrador", modalidad: "servir", creado_en: new Date(), mesa: "3", items: [{ cantidad: 1, descripcion: "Margarita mediana", total_centavos: 1050, extras: [] }],
      subtotal_centavos: 1050, descuento_centavos: 0, envio_centavos: 0, total_centavos: 1050, pagos: [] };
    const t = textoTicket(p, "precuenta", "Al Horno Pizzas (DEMO)");
    expect(t).toContain("SIN VALIDEZ TRIBUTARIA");
    expect(t).toContain("PRECUENTA");
    expect(t).toContain("no reemplaza la factura");
    expect(textoTicket(p, "ticket", "Al Horno Pizzas (DEMO)", 42, 2)).toContain("*** COPIA 2 ***");
  });
});
