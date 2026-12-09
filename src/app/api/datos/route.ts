// AHP-004 §8: carga de datos del negocio. GET → tipos, lista de verificación e historial; GET ?plantilla=tipo&formato=
// xlsx|csv → plantilla. POST {accion:"previa"} → vista previa sin guardar nada; POST {accion:"confirmar", sha256} →
// aplica en una sola transacción, con reautenticación reciente.
import { ruta, param, texto } from "@/server/http";
import { transaccion } from "@/server/db";
import { falla } from "@/server/errores";
import { exigirReautenticacion } from "@/server/seguridad/sesiones";
import { confirmar, descripcionTipos, historialImportaciones, listaVerificacion, normalizarCarga, permisosImportacion, plantillaCsv, plantillaXlsx, vistaPrevia } from "@/server/importacion";

export const GET = ruta("datos.importar", async ({ req, usuario }) => {
  const tipo = param(req, "plantilla");
  if (tipo) {
    const formato = param(req, "formato") === "csv" ? "csv" : "xlsx";
    const cuerpo = formato === "csv" ? Buffer.from(plantillaCsv(tipo), "utf8") : plantillaXlsx(tipo);
    return new Response(new Uint8Array(cuerpo), { headers: {
      "Content-Type": formato === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="plantilla-${tipo.replace(/[^a-z_]/g, "")}.${formato}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
  const [verificacion, historial] = await Promise.all([listaVerificacion(), historialImportaciones()]);
  return { tipos: descripcionTipos(), permitidos: permisosImportacion(usuario), verificacion, historial, demostracion: process.env.AHP_AMBIENTE !== "produccion" };
});

export const POST = ruta("datos.importar", async ({ usuario, cuerpo }) => {
  const tipo = texto(cuerpo.tipo, 40) ?? "";
  const contenido = normalizarCarga(cuerpo);
  if (cuerpo.accion === "previa") return vistaPrevia(usuario, tipo, contenido);
  if (cuerpo.accion === "confirmar") {
    exigirReautenticacion(usuario, "cargar datos del negocio");
    const sha = texto(cuerpo.sha256, 64) ?? "";
    if (!/^[0-9a-f]{64}$/.test(sha)) throw falla("VALIDACION", "Falta la huella de la vista previa.");
    return transaccion((tx) => confirmar(tx, usuario, tipo, contenido, sha));
  }
  throw falla("VALIDACION", "Acción no válida.");
});
