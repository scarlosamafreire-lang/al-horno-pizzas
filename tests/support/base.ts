// Prepara la base de PRUEBAS desde cero: esquema, migraciones y semilla ficticia.
import { migrar } from "../../scripts/migrar";
import { sembrar } from "../../scripts/semilla";
import { cerrarPool, q1, transaccion } from "@/server/db";
import type { Actor, Rol } from "@/server/seguridad/permisos";

export async function prepararBase() {
  const url = process.env.DATABASE_URL!;
  if (!/_test$/.test(new URL(url).pathname)) throw new Error("Las pruebas solo corren contra una base *_test");
  await cerrarPool();
  await migrar(url, { reset: true, silencioso: true });
  return sembrar();
}

export async function actorDe(rol: Rol): Promise<Actor> {
  const u = await q1<{ id: string; nombre: string; delegado_recetas: boolean }>("select id, nombre, delegado_recetas from usuarios where rol=$1 limit 1", [rol]);
  return { usuarioId: u!.id, nombre: u!.nombre, rol, tipo: "usuario", delegadoRecetas: u!.delegado_recetas };
}

export const tx = transaccion;
export { cerrarPool };
