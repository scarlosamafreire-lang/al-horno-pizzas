// AHP-004 §6: catálogo y generación de reportes. GET sin «id» → catálogo y opciones de filtros.
// Exportar deja constancia en la bitácora (quién, qué reporte, qué filtros, en qué formato).
import { ruta, param } from "@/server/http";
import { q, q1, transaccion } from "@/server/db";
import { auditar } from "@/server/auditoria";
import { CATALOGO, generarReporte, validarFiltros } from "@/server/reportes";
import { descripcionFiltros, esDemostracion, exportar } from "@/server/exportar-reporte";

export const GET = ruta("reportes.ver", async ({ req, usuario }) => {
  const id = param(req, "id");
  if (!id) {
    const [productos, categorias, usuarios] = await Promise.all([
      q("select p.id, p.nombre, p.categoria_id from productos p order by p.nombre"),
      q("select id, nombre from categorias order by orden"),
      q("select id, nombre from usuarios order by nombre"),
    ]);
    return { catalogo: CATALOGO, opciones: { productos, categorias, usuarios }, demostracion: esDemostracion() };
  }
  const leer = (k: string) => param(req, k) ?? undefined;
  const entrada = { desde: leer("desde"), hasta: leer("hasta"), canal: leer("canal"), modalidad: leer("modalidad"), producto_id: leer("producto_id"), categoria_id: leer("categoria_id"),
    usuario_id: leer("usuario_id"), metodo: leer("metodo"), agrupar: leer("agrupar") as "dia" | "semana" | "mes" | undefined };
  const f = validarFiltros(entrada);
  const r = await generarReporte(id, f);
  const formato = param(req, "formato");
  if (formato !== "xlsx" && formato !== "pdf" && formato !== "csv") return { reporte: r, demostracion: esDemostracion() };
  const [producto, categoria, quien] = await Promise.all([
    f.producto_id ? q1<{ nombre: string }>("select nombre from productos where id=$1", [f.producto_id]) : null,
    f.categoria_id ? q1<{ nombre: string }>("select nombre from categorias where id=$1", [f.categoria_id]) : null,
    f.usuario_id ? q1<{ nombre: string }>("select nombre from usuarios where id=$1", [f.usuario_id]) : null,
  ]);
  const texto = descripcionFiltros(f, { producto: producto?.nombre, categoria: categoria?.nombre, usuario: quien?.nombre }, r);
  const x = exportar(r, formato, texto, usuario.nombre);
  await transaccion((tx) => auditar(tx, usuario, "reporte.exportar", "reporte", null, { reporte: id, formato, filtros: f, filas: r.filas.length }));
  return new Response(new Uint8Array(x.cuerpo), { headers: { "Content-Type": x.tipo, "Content-Disposition": `attachment; filename="${x.nombre}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
});
