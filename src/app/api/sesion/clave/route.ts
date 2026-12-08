import { ruta } from "@/server/http";
import { transaccion } from "@/server/db";
import { cambiarMiClave } from "@/server/usuarios";
export const POST = ruta<{ actual: string; nueva: string }>(null, async ({ usuario, cuerpo }) => {
  await transaccion((tx) => cambiarMiClave(tx, usuario, String(cuerpo.actual ?? ""), String(cuerpo.nueva ?? "")));
  return { ok: true, mensaje: "Contraseña actualizada. Vuelve a ingresar." };
});
