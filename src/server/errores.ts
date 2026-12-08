export type CodigoError = "VALIDACION" | "NO_AUTENTICADO" | "PROHIBIDO" | "NO_ENCONTRADO" | "CONFLICTO" | "STOCK" | "ESTADO" | "LIMITE" | "DESACTIVADO" | "REAUTENTICAR";

export class ErrorDominio extends Error {
  constructor(public codigo: CodigoError, mensaje: string, public datos?: Record<string, unknown>) { super(mensaje); this.name = "ErrorDominio"; }
}
export const estadoHttp: Record<CodigoError, number> = {
  VALIDACION: 400, NO_AUTENTICADO: 401, PROHIBIDO: 403, NO_ENCONTRADO: 404, CONFLICTO: 409, STOCK: 409, ESTADO: 409, LIMITE: 429, DESACTIVADO: 423, REAUTENTICAR: 401,
};
export const falla = (codigo: CodigoError, mensaje: string, datos?: Record<string, unknown>) => new ErrorDominio(codigo, mensaje, datos);
