// AHP-003 §2: sesiones en dispositivos compartidos — inactividad, bloqueo rápido, revocación, cambio de permisos,
// reautenticación para acciones sensibles y confianza en la IP reenviada.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { iniciarSesion, validarSesion, cerrarSesion, reautenticar, exigirReautenticacion, minutosInactividad, hashToken } from "@/server/seguridad/sesiones";
import { actualizarUsuario } from "@/server/usuarios";
import { ipDesdeCabeceras } from "@/server/seguridad/ip";
import { CLAVE_DEMO } from "../../scripts/semilla";

const ingresar = (rol: string) => iniciarSesion(`${rol}@demo.alhorno.test`, CLAVE_DEMO, null, "vitest");
const motivo = async (token: string) => (await q1<{ m: string | null }>("select motivo_cierre m from sesiones where id=$1", [hashToken(token)]))?.m;
const envejecer = (token: string, campo: "ultima_actividad" | "reautenticado_en", minutos: number) =>
  q(`update sesiones set ${campo} = now() - ($2 || ' minutes')::interval where id = $1`, [hashToken(token), String(minutos)]);

beforeAll(async () => { await prepararBase(); });
afterAll(async () => { await cerrarPool(); });

describe("inactividad", () => {
  it("política configurable por rol, con cocina más larga por defecto", () => {
    expect(minutosInactividad("caja", {})).toBe(30);
    expect(minutosInactividad("cocina", {})).toBe(240);
    expect(minutosInactividad("caja", { AHP_INACTIVIDAD_MIN: "10" })).toBe(10);
    expect(minutosInactividad("cocina", { AHP_INACTIVIDAD_MIN_COCINA: "60" })).toBe(60);
    expect(minutosInactividad("caja", { AHP_INACTIVIDAD_MIN: "-5" })).toBe(1);
  });

  it("vence tras el plazo sin acciones del usuario y queda registrada como inactividad", async () => {
    const { token } = await ingresar("caja");
    expect(await validarSesion(token)).not.toBeNull();
    await envejecer(token, "ultima_actividad", 31);
    expect(await validarSesion(token)).toBeNull();
    expect(await motivo(token)).toBe("inactividad");
    await envejecer(token, "ultima_actividad", 0);
    expect(await validarSesion(token)).toBeNull(); // revocada: no revive
  });

  it("los refrescos automáticos no cuentan como actividad; una acción del usuario sí", async () => {
    const { token } = await ingresar("caja");
    await envejecer(token, "ultima_actividad", 20);
    await validarSesion(token); // sondeo de pantalla
    const tras = await q1<{ min: number }>("select (extract(epoch from now() - ultima_actividad)/60)::float8 min from sesiones where id=$1", [hashToken(token)]);
    expect(tras!.min).toBeGreaterThan(19);
    await validarSesion(token, null, { actividad: true });
    const tras2 = await q1<{ min: number }>("select (extract(epoch from now() - ultima_actividad)/60)::float8 min from sesiones where id=$1", [hashToken(token)]);
    expect(tras2!.min).toBeLessThan(1);
  });
});

describe("bloqueo y revocación", () => {
  it("el bloqueo rápido revoca la sesión en el servidor", async () => {
    const { token } = await ingresar("caja");
    await cerrarSesion(token, "bloqueo");
    expect(await validarSesion(token)).toBeNull();
    expect(await motivo(token)).toBe("bloqueo");
  });

  it("cambiar el rol o desactivar a un usuario invalida al instante todas sus sesiones abiertas", async () => {
    const a = await ingresar("despacho"), b = await ingresar("despacho");
    const prop = await actorDe("propietaria");
    await tx((t) => actualizarUsuario(t, prop, a.usuario.id, { rol: "consulta" }));
    expect(await validarSesion(a.token)).toBeNull();
    expect(await validarSesion(b.token)).toBeNull();
    expect(await motivo(a.token)).toBe("revocacion");
    await tx((t) => actualizarUsuario(t, prop, a.usuario.id, { rol: "despacho" }));
    expect(await validarSesion(a.token)).toBeNull(); // volver al rol original no resucita sesiones
    const c = await ingresar("despacho");
    await tx((t) => actualizarUsuario(t, prop, c.usuario.id, { activo: false }));
    expect(await validarSesion(c.token)).toBeNull();
    await expect(ingresar("despacho")).rejects.toThrow(/incorrectos/);
    await tx((t) => actualizarUsuario(t, prop, c.usuario.id, { activo: true }));
  });
});

describe("reautenticación para acciones sensibles", () => {
  it("exige contraseña reciente; la incorrecta no habilita; vence a los cinco minutos", async () => {
    const { token } = await ingresar("propietaria");
    let u = (await validarSesion(token))!;
    expect(() => exigirReautenticacion(u, "cambiar usuarios")).toThrow(/Confirma tu contraseña/);
    await expect(reautenticar(u, "incorrecta-123456", null)).rejects.toThrow(/incorrecta/);
    u = (await validarSesion(token))!;
    expect(() => exigirReautenticacion(u, "cambiar usuarios")).toThrow();
    await reautenticar(u, CLAVE_DEMO, null);
    u = (await validarSesion(token))!;
    expect(() => exigirReautenticacion(u, "cambiar usuarios")).not.toThrow();
    await envejecer(token, "reautenticado_en", 6);
    u = (await validarSesion(token))!;
    expect(() => exigirReautenticacion(u, "cambiar usuarios")).toThrow();
    const audit = await q1<{ n: string }>("select count(*) n from bitacora where accion='sesion.reautenticar'");
    expect(Number(audit!.n)).toBeGreaterThan(0);
  });

  it("limita los intentos de reautenticación (fuerza bruta)", async () => {
    const { token } = await ingresar("admin");
    const u = (await validarSesion(token))!;
    for (let i = 0; i < 5; i++) await expect(reautenticar(u, `mala-${i}-xxxxxxxx`, null)).rejects.toThrow(/incorrecta/);
    await expect(reautenticar(u, CLAVE_DEMO, null)).rejects.toThrow(/Demasiadas/);
  });
});

describe("IP reenviada", () => {
  it("sin proxy declarado no se confía en X-Forwarded-For", () => {
    expect(ipDesdeCabeceras("1.2.3.4", 0)).toBeNull();
    expect(ipDesdeCabeceras(null, 1)).toBeNull();
  });
  it("con un proxy propio se toma la entrada que él añadió, no la que escribió el cliente", () => {
    expect(ipDesdeCabeceras("6.6.6.6, 200.1.1.1", 1)).toBe("200.1.1.1");
    expect(ipDesdeCabeceras("6.6.6.6, 200.1.1.1, 10.0.0.2", 2)).toBe("200.1.1.1");
    expect(ipDesdeCabeceras("basura<script>", 1)).toBeNull();
  });
});
