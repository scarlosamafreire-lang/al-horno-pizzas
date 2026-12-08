import { ruta, uuid } from "@/server/http";
import { transaccion, q } from "@/server/db";
import { falla } from "@/server/errores";
import { crearReceta, crearVersion, aprobarVersion, validarComponentes, formulaUnidad, costoConsumo } from "@/server/recetas";
import { exigir } from "@/server/guardias";

export const GET = ruta(["recetas.ver", "recetas.gestionar"], async () => {
  const recetas = await q(`select r.*, p.nombre producto, m.nombre masa, e.nombre extra, t.nombre tamano,
      (select row_to_json(v) from (select id, version, estado, rendimiento, rendimiento_unidad, aprobado_en from receta_versiones where receta_id=r.id and estado='aprobada') v) aprobada,
      (select json_agg(v order by v.version desc) from (select id, version, estado, rendimiento, rendimiento_unidad, notas, creado_en, aprobado_en from receta_versiones where receta_id=r.id) v) versiones
    from recetas r left join productos p on p.id=r.producto_id left join masas m on m.id=r.masa_id left join extras e on e.id=r.extra_id left join tamanos t on t.id=r.tamano_id
    order by case r.clase when 'producto' then 1 when 'masa' then 2 when 'extra' then 3 when 'empaque' then 4 else 5 end, r.nombre, t.orden nulls first, r.modalidad`);
  const componentes = await q(`select c.version_id, c.insumo_id, c.subreceta_id, c.cantidad, c.merma_pct, i.nombre insumo, i.unidad, i.costo_promedio, s.nombre subreceta
    from receta_componentes c left join insumos i on i.id=c.insumo_id left join recetas s on s.id=c.subreceta_id`);
  const insumos = await q("select id, codigo, nombre, unidad, tipo, costo_promedio from insumos where activo order by tipo, nombre");
  const [productos, masas, extras, tamanos] = await Promise.all([q("select id, nombre from productos order by nombre"), q("select id, nombre from masas order by codigo"), q("select id, nombre from extras order by nombre"), q("select id, nombre from tamanos order by orden")]);
  return { recetas, componentes, insumos, productos, masas, extras, tamanos };
});

export const POST = ruta(null, async ({ usuario, cuerpo: b }) => {
  exigir(usuario, "recetas.gestionar");
  switch (b.accion) {
    case "crear_receta": return { id: await transaccion((tx) => crearReceta(tx, usuario, b as never)) };
    case "crear_version": {
      const comps = (Array.isArray(b.componentes) ? b.componentes : []).map((c: Record<string, unknown>) => ({ insumo_id: c.insumo_id ? uuid(c.insumo_id) : null, subreceta_id: c.subreceta_id ? uuid(c.subreceta_id) : null, cantidad: Number(c.cantidad), merma_pct: Number(c.merma_pct ?? 0) }));
      const recetaId = uuid(b.receta_id);
      validarComponentes(comps, recetaId);
      return transaccion((tx) => crearVersion(tx, usuario, recetaId, { componentes: comps, rendimiento: b.rendimiento == null ? undefined : Number(b.rendimiento), rendimiento_unidad: b.rendimiento_unidad as string | undefined, notas: String(b.notas ?? "") }));
    }
    case "aprobar": await transaccion((tx) => aprobarVersion(tx, usuario, uuid(b.version_id))); return { ok: true };
    case "simular": {
      const f = await transaccion((tx) => formulaUnidad(tx, { producto_id: uuid(b.producto_id), tamano_id: b.tamano_id ? uuid(b.tamano_id) : null, masa_id: b.masa_id ? uuid(b.masa_id) : null, extras: [], modalidad: (b.modalidad as never) ?? "para_llevar" }));
      const costo = f.faltantes.length ? null : await transaccion((tx) => costoConsumo(tx, f.consumo));
      const ids = [...f.consumo.keys()];
      const ins = ids.length ? await q<{ id: string; nombre: string; unidad: string }>("select id, nombre, unidad from insumos where id = any($1)", [ids]) : [];
      return { faltantes: f.faltantes, costo_centavos: costo == null ? null : Math.round(costo), consumo: ins.map((i) => ({ ...i, cantidad: f.consumo.get(i.id) })) };
    }
    default: throw falla("VALIDACION", "Acción desconocida.");
  }
});
