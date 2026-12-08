import { falla } from "./errores";
import { puede, type Actor, type Permiso } from "./seguridad/permisos";

export function exigir(actor: Actor, permiso: Permiso) {
  if (!puede(actor, permiso)) throw falla("PROHIBIDO", "Tu rol no tiene permiso para esta acción.", { permiso });
}
