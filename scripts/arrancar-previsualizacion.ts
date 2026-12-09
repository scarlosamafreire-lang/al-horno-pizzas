// Arranque de la PREVISUALIZACIÓN PRIVADA (AHP-003.1). Es el comando de inicio del servicio web en el alojamiento
// gratuito (render.yaml). No es un arranque de producción: se niega a correr si el ambiente no es «demo» o si hay
// alguna integración real habilitada.
//
//   1. Comprueba la configuración (falla cerrado).
//   2. Si el proveedor lo permite, crea o actualiza el rol de APLICACIÓN (ahp_app) con la contraseña AHP_CLAVE_ROL_APP,
//      para que el servidor web no use el rol dueño del esquema. Si no lo permite, sigue con un solo rol y lo avisa.
//   3. Aplica las migraciones pendientes (NO destructivo: nunca DROP; las aplicadas no se repiten).
//   4. Siembra los datos ficticios SOLO si la base está vacía (un reinicio no borra lo que se probó).
//   5. Arranca `next start` en $PORT con la URL del rol de aplicación.
//
// La contraseña de las cuentas ficticias es AHP_CLAVE_DEMO (16+ caracteres; la del manual se rechaza). No se imprime
// ningún secreto.
import "./cargar-entorno";
import { spawn } from "node:child_process";
import { Client } from "pg";
import { migrar } from "./migrar";
import { ambiente } from "../src/lib/ambiente";

const INTEGRACIONES = ["WHATSAPP_HABILITADO", "PEDIDOSYA_HABILITADO", "UBEREATS_HABILITADO", "SRI_TRANSMISION_HABILITADA", "SRI_PRODUCCION_HABILITADA"];
const ROL_APP = "ahp_app";
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Motivos para NO arrancar (vacío = se puede). Función pura, probada en tests/unit/previsualizacion.test.ts. */
export function motivosParaNoArrancar(env: Record<string, string | undefined>): string[] {
  const m: string[] = [];
  if (env.AHP_AMBIENTE !== "demo") m.push(`AHP_AMBIENTE debe ser «demo» (valor: ${env.AHP_AMBIENTE ?? "ausente"}).`);
  if (env.AHP_PRODUCCION === "si") m.push("AHP_PRODUCCION=si: esto es una previsualización, no producción.");
  for (const k of INTEGRACIONES) if ((env[k] ?? "no") !== "no") m.push(`${k} debe ser «no»: las integraciones reales siguen desactivadas.`);
  if (env.AHP_ACCESOS_DEMO === "si") m.push("AHP_ACCESOS_DEMO=si no se admite: el ingreso no muestra accesos de demostración.");
  if (!env.DATABASE_URL_MIGRACION) m.push("Falta DATABASE_URL_MIGRACION (conexión del dueño de la base).");
  const clave = env.AHP_CLAVE_DEMO ?? "";
  if (clave.length < 16 || clave === "PruebaLocal-2026") m.push("AHP_CLAVE_DEMO: 16 o más caracteres propios (la contraseña del manual no se admite).");
  if ((env.AHP_SECRETO_SESION ?? "").length < 32) m.push("AHP_SECRETO_SESION: 32 o más caracteres aleatorios.");
  if ((env.AHP_CLAVE_ROL_APP ?? "").length > 0 && (env.AHP_CLAVE_ROL_APP ?? "").length < 24) m.push("AHP_CLAVE_ROL_APP: 24 o más caracteres.");
  return m;
}

/** Intenta separar el rol de la aplicación. Devuelve la URL con la que debe conectarse el servidor web. */
async function rolDeAplicacion(urlDueno: string, clave: string | undefined): Promise<{ url: string; separado: boolean; nota: string }> {
  if (!clave) return { url: urlDueno, separado: false, nota: "AHP_CLAVE_ROL_APP no definida: un solo rol." };
  const c = new Client({ connectionString: urlDueno });
  await c.connect();
  let existe = 0;
  try {
    const base = (await c.query("select current_database() b")).rows[0].b as string;
    existe = (await c.query("select 1 from pg_roles where rolname=$1", [ROL_APP])).rowCount ?? 0;
    // al reiniciar el rol ya existe: solo se renueva la contraseña (cambiar atributos exige privilegios que un dueño
    // con CREATEROLE no siempre tiene, y antes eso hacía caer en silencio a un solo rol)
    await c.query(existe ? `alter role ${ROL_APP} with login password ${lit(clave)}` : `create role ${ROL_APP} login nocreatedb nocreaterole password ${lit(clave)}`);
    await c.query(`grant connect, temporary on database "${base.replace(/"/g, '""')}" to ${ROL_APP}`);
    const u = new URL(urlDueno);
    u.username = ROL_APP; u.password = encodeURIComponent(clave);
    return { url: u.toString(), separado: true, nota: "rol de aplicación separado del dueño del esquema" };
  } catch (e) {
    const code = (e as { code?: string }).code;
    // si el rol ya existía, la separación SÍ era posible: no se degrada en silencio a un solo rol
    if (code === "42501" && !existe) return { url: urlDueno, separado: false, nota: "el proveedor no permite crear roles: un solo rol (ver docs/directiva-ahp-003-1.md)" };
    throw e;
  } finally { await c.end(); }
}

async function baseVacia(url: string) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try { return !(await c.query("select 1 from usuarios limit 1")).rowCount; } finally { await c.end(); }
}

async function principal() {
  const motivos = motivosParaNoArrancar(process.env);
  if (ambiente() !== "demo") motivos.push("El ambiente efectivo no es «demo».");
  if (motivos.length) throw new Error(`Previsualización BLOQUEADA:\n - ${motivos.join("\n - ")}`);
  const dueno = process.env.DATABASE_URL_MIGRACION!;

  const rol = await rolDeAplicacion(dueno, process.env.AHP_CLAVE_ROL_APP);
  console.log(`[previsualización] base: ${rol.nota}`);
  await migrar(dueno, { reset: false, silencioso: true, rolApp: rol.separado ? ROL_APP : "__sin_rol_app__" });
  console.log("[previsualización] migraciones al día (sin borrar nada)");

  if (await baseVacia(dueno)) {
    process.env.DATABASE_URL = dueno; // la semilla escribe con el dueño
    const { sembrar } = await import("./semilla");
    const { cerrarPool } = await import("../src/server/db");
    await sembrar();
    await cerrarPool();
    console.log("[previsualización] base vacía: semilla FICTICIA cargada");
  } else console.log("[previsualización] la base ya tiene datos: se conservan");

  const puerto = process.env.PORT ?? "10000";
  const hijo = spawn("npx", ["next", "start", "-p", puerto], { stdio: "inherit", env: { ...process.env, DATABASE_URL: rol.url, DATABASE_URL_MIGRACION: "" } });
  for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => hijo.kill(s));
  hijo.on("exit", (c) => process.exit(c ?? 0));
}

if (process.argv[1]?.endsWith("arrancar-previsualizacion.ts")) principal().catch((e) => { console.error(e.message); process.exit(1); });
