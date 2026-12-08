// AHP-003 §2: la compuerta de operaciones destructivas falla cerrada y ninguna base queda destruida al bloquear.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { motivosDeBloqueo, exigirDestinoDesechable, MARCA_DESECHABLE } from "../../scripts/guardia-bd";
import { migrar } from "../../scripts/migrar";
import { prepararBase, cerrarPool } from "../support/base";

const MIG = process.env.DATABASE_URL_MIGRACION!;
const APP = process.env.DATABASE_URL!;
const ok = { base: "al_horno_test", direccion: "127.0.0.1/32", marca: MARCA_DESECHABLE };
const envOk = { AHP_AMBIENTE: "test" };
const conBase = (url: string, base: string) => Object.assign(new URL(url), { pathname: `/${base}` }).toString();

async function tablas(url: string) {
  const c = new Client({ connectionString: url }); await c.connect();
  try { return Number((await c.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n); } finally { await c.end(); }
}

describe("motivosDeBloqueo (función pura)", () => {
  const url = "postgres://u:p@127.0.0.1:5433/al_horno_test";
  it("permite solo cuando se cumplen todas las condiciones", () => {
    expect(motivosDeBloqueo({ env: envOk, url, confirmar: "al_horno_test", servidor: ok })).toEqual([]);
  });
  it.each([
    ["sin AHP_AMBIENTE", { env: {}, url, confirmar: "al_horno_test", servidor: ok }, /AHP_AMBIENTE/],
    ["AHP_AMBIENTE=produccion", { env: { AHP_AMBIENTE: "produccion" }, url, confirmar: "al_horno_test", servidor: ok }, /AHP_AMBIENTE/],
    ["valor desconocido", { env: { AHP_AMBIENTE: "staging" }, url, confirmar: "al_horno_test", servidor: ok }, /AHP_AMBIENTE/],
    ["NODE_ENV=production con ambiente test", { env: { AHP_AMBIENTE: "test", NODE_ENV: "production" }, url, confirmar: "al_horno_test", servidor: ok }, /AHP_AMBIENTE/],
    ["AHP_PRODUCCION=si", { env: { ...envOk, AHP_PRODUCCION: "si" }, url, confirmar: "al_horno_test", servidor: ok }, /AHP_PRODUCCION/],
    ["host remoto", { env: envOk, url: "postgres://u:p@db.ejemplo.com:5432/al_horno_test", confirmar: "al_horno_test", servidor: ok }, /Host no local/],
    ["base operativa «al_horno»", { env: envOk, url: "postgres://u:p@127.0.0.1:5433/al_horno", confirmar: "al_horno", servidor: { ...ok, base: "al_horno" } }, /lista de bases desechables/],
    ["nombre parecido", { env: envOk, url: "postgres://u:p@127.0.0.1:5433/al_horno_prod", confirmar: "al_horno_prod", servidor: { ...ok, base: "al_horno_prod" } }, /lista de bases desechables/],
    ["sin confirmación", { env: envOk, url, confirmar: null, servidor: ok }, /confirmación/],
    ["confirmación de otra base", { env: envOk, url, confirmar: "al_horno_dev", servidor: ok }, /confirmación/],
    ["sin marca en el servidor", { env: envOk, url, confirmar: "al_horno_test", servidor: { ...ok, marca: null } }, /marca/],
    ["servidor reporta otra base", { env: envOk, url, confirmar: "al_horno_test", servidor: { ...ok, base: "al_horno" } }, /distinta/],
    ["servidor en interfaz pública", { env: envOk, url, confirmar: "al_horno_test", servidor: { ...ok, direccion: "10.0.0.8/32" } }, /loopback/],
    ["destino no verificable", { env: envOk, url, confirmar: "al_horno_test" }, /verificar el destino/],
  ])("bloquea: %s", (_n, h, motivo) => {
    const m = motivosDeBloqueo(h as Parameters<typeof motivosDeBloqueo>[0]);
    expect(m.length).toBeGreaterThan(0);
    expect(m.join(" ")).toMatch(motivo);
  });
});

describe("contra PostgreSQL real", () => {
  beforeAll(async () => { await prepararBase(); });
  afterAll(async () => { await cerrarPool(); });

  it("sin indicador de ambiente, el reset se bloquea y la base de pruebas conserva sus tablas", async () => {
    const antes = await tablas(MIG);
    const c = new Client({ connectionString: MIG }); await c.connect();
    await expect(exigirDestinoDesechable(c, MIG, "al_horno_test", {} as NodeJS.ProcessEnv)).rejects.toThrow(/BLOQUEADA/);
    await c.end();
    expect(await tablas(MIG)).toBe(antes);
  });

  it("una base sin marca (quitada temporalmente) bloquea migrar --reset sin borrar nada", async () => {
    const antes = await tablas(MIG);
    const c = new Client({ connectionString: MIG }); await c.connect();
    await c.query("comment on database al_horno_test is null");
    try {
      await expect(migrar(MIG, { reset: true, confirmar: "al_horno_test", silencioso: true })).rejects.toThrow(/marca/);
    } finally { await c.query(`comment on database al_horno_test is '${MARCA_DESECHABLE}'`); await c.end(); }
    expect(await tablas(MIG)).toBe(antes);
  });

  it("una base con nombre operativo («al_horno», si existe localmente) no se puede reiniciar", async () => {
    const url = conBase(APP, "al_horno");
    let existe = true;
    try { await tablas(url); } catch { existe = false; }
    await expect(migrar(url, { reset: true, confirmar: "al_horno", silencioso: true })).rejects.toThrow(existe ? /bases desechables/ : /.+/);
    if (existe) expect(await tablas(url)).toBeGreaterThan(0);
  });

  it("el rol de la aplicación no puede cambiar estructura ni reescribir la bitácora o el kardex", async () => {
    const c = new Client({ connectionString: APP }); await c.connect();
    try {
      await expect(c.query("drop table pedidos")).rejects.toThrow(/owner|propietario|permission|permiso/i);
      await expect(c.query("drop schema public cascade")).rejects.toThrow(/owner|propietario|permission|permiso/i);
      await expect(c.query("create table intrusa(x int)")).rejects.toThrow(/permission|permiso/i);
      await expect(c.query("delete from bitacora")).rejects.toThrow(/permission|permiso/i);
      await expect(c.query("update kardex set cantidad = 0")).rejects.toThrow(/permission|permiso/i);
      await expect(c.query("truncate pedido_eventos")).rejects.toThrow(/permission|permiso/i);
      await expect(c.query("create database intrusa")).rejects.toThrow(/permission|permiso/i);
    } finally { await c.end(); }
  });
});
