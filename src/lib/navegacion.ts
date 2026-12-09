import type { Permiso } from "@/server/seguridad/permisos";

export type Seccion = { ruta: string; titulo: string; grupo: "Operación" | "Producción" | "Negocio" | "Sistema"; permisos: Permiso[] };

export const SECCIONES: Seccion[] = [
  { ruta: "/panel", titulo: "Panel", grupo: "Operación", permisos: ["panel.ver"] },
  { ruta: "/pos", titulo: "Vender", grupo: "Operación", permisos: ["pos.vender"] },
  { ruta: "/caja", titulo: "Caja", grupo: "Operación", permisos: ["caja.turno", "caja.verificar_transferencias"] },
  { ruta: "/pedidos", titulo: "Pedidos", grupo: "Operación", permisos: ["pedidos.ver"] },
  { ruta: "/cocina", titulo: "Cocina", grupo: "Operación", permisos: ["cocina.operar"] },
  { ruta: "/despacho", titulo: "Despacho", grupo: "Operación", permisos: ["despacho.operar"] },
  { ruta: "/tracker", titulo: "Tracker", grupo: "Operación", permisos: ["pedidos.ver"] },
  { ruta: "/canales", titulo: "Canales", grupo: "Operación", permisos: ["canales.gestionar", "canales.simular"] },
  { ruta: "/menu", titulo: "Menú", grupo: "Producción", permisos: ["menu.gestionar"] },
  { ruta: "/recetas", titulo: "Recetas", grupo: "Producción", permisos: ["recetas.ver", "recetas.gestionar"] },
  { ruta: "/inventario", titulo: "Inventario", grupo: "Producción", permisos: ["inventario.ver"] },
  { ruta: "/compras", titulo: "Compras", grupo: "Producción", permisos: ["compras.gestionar"] },
  { ruta: "/finanzas", titulo: "Finanzas", grupo: "Negocio", permisos: ["finanzas.ver"] },
  { ruta: "/reportes", titulo: "Reportes", grupo: "Negocio", permisos: ["reportes.ver"] },
  { ruta: "/facturacion", titulo: "Facturación", grupo: "Negocio", permisos: ["facturacion.emitir", "finanzas.ver"] },
  { ruta: "/clientes", titulo: "Clientes", grupo: "Negocio", permisos: ["clientes.ver"] },
  { ruta: "/impresion", titulo: "Impresoras", grupo: "Sistema", permisos: ["impresion.ver"] },
  { ruta: "/usuarios", titulo: "Usuarios", grupo: "Sistema", permisos: ["usuarios.gestionar"] },
  { ruta: "/auditoria", titulo: "Auditoría", grupo: "Sistema", permisos: ["auditoria.ver"] },
  { ruta: "/datos", titulo: "Carga de datos", grupo: "Sistema", permisos: ["datos.importar"] },
  { ruta: "/configuracion", titulo: "Configuración", grupo: "Sistema", permisos: ["configuracion.gestionar"] },
];

/** Primera pantalla útil para cada rol. */
export const INICIO_ROL: Record<string, string> = { propietaria: "/panel", administracion: "/panel", caja: "/caja", cocina: "/cocina", despacho: "/despacho", consulta: "/panel" };
