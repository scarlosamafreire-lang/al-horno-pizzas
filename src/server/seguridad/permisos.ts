// Matriz de permisos por rol. Se valida SIEMPRE en el servidor (rutas API y páginas);
// la interfaz solo oculta lo que el rol no puede usar.
import { simulacionPermitida } from "../../lib/ambiente";
export const ROLES = ["propietaria", "administracion", "caja", "cocina", "despacho", "consulta"] as const;
export type Rol = (typeof ROLES)[number];

export const PERMISOS = [
  "panel.ver", "pos.vender", "pedidos.ver", "pedidos.gestionar", "pedidos.cancelar", "pedidos.cancelar_produccion",
  "descuentos.manual", "caja.turno", "caja.verificar_transferencias", "caja.reembolsar",
  "cocina.operar", "despacho.operar", "menu.gestionar", "recetas.gestionar", "recetas.ver",
  "inventario.ver", "inventario.ajustar", "inventario.mermas", "compras.gestionar",
  "finanzas.ver", "finanzas.gestionar", "facturacion.emitir", "facturacion.configurar",
  "clientes.ver", "clientes.gestionar", "marketing.gestionar", "canales.gestionar", "canales.simular",
  "impresion.ver", "impresion.reimprimir", "impresion.configurar", "usuarios.gestionar", "auditoria.ver", "configuracion.gestionar",
  // AHP-004
  "devoluciones.registrar", "devoluciones.autorizar", "reportes.ver", "datos.importar",
] as const;
export type Permiso = (typeof PERMISOS)[number];

const TODOS = [...PERMISOS];
export const MATRIZ: Record<Rol, readonly Permiso[]> = {
  propietaria: TODOS,
  administracion: TODOS.filter((p) => !["recetas.gestionar", "usuarios.gestionar", "facturacion.configurar", "configuracion.gestionar"].includes(p)),
  caja: ["pos.vender", "pedidos.ver", "pedidos.gestionar", "pedidos.cancelar", "caja.turno", "caja.verificar_transferencias",
    "despacho.operar", "facturacion.emitir", "clientes.ver", "clientes.gestionar", "inventario.ver", "impresion.ver", "impresion.reimprimir", "canales.simular",
    "devoluciones.registrar",
    // Al Horno: cocina no tiene pantalla, solo la impresora de comandas. Caja lleva la pantalla de Cocina (confirma los
    // cambios de pedido, marca «Al horno» y «Listo») y registra las mermas.
    "cocina.operar", "inventario.mermas"],
  cocina: ["pedidos.ver", "cocina.operar", "inventario.ver", "inventario.mermas", "recetas.ver", "impresion.ver", "impresion.reimprimir"],
  despacho: ["pedidos.ver", "despacho.operar"],
  consulta: ["panel.ver", "pedidos.ver", "inventario.ver", "recetas.ver", "finanzas.ver", "clientes.ver", "auditoria.ver", "reportes.ver"],
};

export type Actor = {
  usuarioId: string | null;
  nombre: string;
  rol: Rol | null;
  tipo: "usuario" | "sistema" | "bot" | "integracion";
  delegadoRecetas?: boolean;
  ip?: string | null;
};

export function puede(actor: Actor, permiso: Permiso): boolean {
  // los simuladores no existen en producción, para nadie (fail-closed: sin AHP_AMBIENTE se considera producción)
  if (permiso === "canales.simular" && !simulacionPermitida()) return false;
  if (actor.tipo === "sistema") return true;
  if (!actor.rol) return false;
  if (permiso === "recetas.gestionar" && actor.delegadoRecetas && actor.rol === "administracion") return true;
  return MATRIZ[actor.rol].includes(permiso);
}

export const ETIQUETA_ROL: Record<Rol, string> = {
  propietaria: "Propietaria", administracion: "Administración", caja: "Caja", cocina: "Cocina", despacho: "Despacho", consulta: "Consulta",
};

export const SISTEMA: Actor = { usuarioId: null, nombre: "Sistema", rol: null, tipo: "sistema" };
export const BOT_WHATSAPP: Actor = { usuarioId: null, nombre: "Bot WhatsApp", rol: null, tipo: "bot" };
export const integracion = (canal: string): Actor => ({ usuarioId: null, nombre: `Integración ${canal}`, rol: null, tipo: "integracion" });
