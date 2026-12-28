// Carga la CARTA REAL de Al Horno (docs/menu-al-horno.md) en un ambiente de DEMOSTRACIÓN, solo a través de la API y la
// «Carga de datos» del propio sistema (vista previa → confirmación con reautenticación, auditada). Solo AGREGA o ACTUALIZA:
// no borra ni reinicia nada, y se puede repetir (lo que ya está se omite).
//
//   AHP_CARGAR_CARTA=si npx tsx scripts/cargar-carta-demo.ts                                  (servidor local)
//   AHP_CARGAR_CARTA=si AHP_URL=https://… AHP_CLAVE_DEMO=… npx tsx scripts/cargar-carta-demo.ts   (previsualización)
//
// Nombres, ingredientes, tamaños y precios: los de la carta, confirmados por Presidencia.
// Recetas, gramos, costos de insumos y existencias: de DEMOSTRACIÓN, para que la demo pueda vender. No son las fórmulas ni
// los costos del negocio: los define la propietaria con cocina antes de operar.
// Compuertas: AHP_CARGAR_CARTA=si; el servidor debe declararse ambiente de demostración; cuentas @demo.alhorno.test.
import { randomUUID } from "node:crypto";

const BASE = (process.env.AHP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE);
const CLAVE = process.env.AHP_CLAVE_DEMO ?? (LOCAL ? "PruebaLocal-2026" : "");
if (process.env.AHP_CARGAR_CARTA !== "si") { console.error("Bloqueado: define AHP_CARGAR_CARTA=si."); process.exit(2); }
if (!CLAVE) { console.error("Bloqueado: para un servidor remoto define AHP_CLAVE_DEMO."); process.exit(2); }
const H = { "x-ahp": "1", "content-type": "application/json", origin: BASE };
const TAM = ["P", "PQ", "M", "F"] as const;
type Tam = (typeof TAM)[number];
const ESC: Record<Tam, number> = { P: 0.2, PQ: 0.55, M: 1, F: 1.55 }; // gramos de demostración ~ superficie (16, 27, 37, 46 cm)

type Api = <T = any>(ruta: string, cuerpo?: unknown) => Promise<T>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function sesion(cuenta: string): Promise<Api> {
  const r = await fetch(BASE + "/api/sesion", { method: "POST", headers: H, body: JSON.stringify({ email: `${cuenta}@demo.alhorno.test`, clave: CLAVE }) });
  if (!r.ok) throw new Error(`No se pudo ingresar con la cuenta ficticia «${cuenta}» (${r.status}).`);
  const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (ruta, cuerpo) => {
    if (cuerpo !== undefined) await new Promise((r) => setTimeout(r, 300)); // el sistema admite 240 escrituras por minuto por usuario
    const x = await fetch(BASE + ruta, { method: cuerpo === undefined ? "GET" : "POST", headers: { ...H, cookie }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    const j = await x.json().catch(() => ({}));
    if (!x.ok) throw new Error(`${ruta}: ${x.status} ${JSON.stringify(j).slice(0, 400)}`);
    return j;
  };
}
const paso = (t: string) => console.log(`  ✓ ${t}`);
const csv = (cab: string, filas: (string | number)[][]) => [cab, ...filas.map((f) => f.map((v) => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(";"))].join("\n") + "\n";

// ───────── Datos ─────────
// Insumos que la carta necesita y la demo no tenía. Costos (USD por kg o por unidad) y existencias: de DEMOSTRACIÓN.
const INSUMOS: [string, string, "g" | "und", "ingrediente" | "empaque", number, number][] = [
  ["SALA", "Salame ahumado", "g", "ingrediente", 500, 14], ["TOC", "Tocino ahumado", "g", "ingrediente", 500, 12],
  ["CHED", "Queso cheddar", "g", "ingrediente", 500, 11], ["CARNE", "Carne de res", "g", "ingrediente", 800, 9],
  ["POLLO", "Pollo", "g", "ingrediente", 800, 7], ["CHOR", "Chorizo ranchero", "g", "ingrediente", 500, 10],
  ["ACEIT", "Aceitunas verdes", "g", "ingrediente", 300, 8], ["BBQ", "Salsa BBQ", "g", "ingrediente", 500, 5],
  ["MAIZ", "Maíz dulce", "g", "ingrediente", 500, 4], ["TOMF", "Tomate fresco", "g", "ingrediente", 500, 2],
  ["ALBA", "Albahaca", "g", "ingrediente", 50, 20], ["CHILI", "Chili con carne", "g", "ingrediente", 500, 8],
  ["PICO", "Pico de gallo", "g", "ingrediente", 300, 4], ["NACHO", "Nachos", "g", "ingrediente", 300, 10],
  ["CJQ", "Caja pizza pequeña", "und", "empaque", 30, 0.21],
];
// [código, nombre, categoría, descripción, precios P/PQ/M/F, receta de demostración para la Mediana (gramos)]
const CARTA: [string, string, string, string, [string, string, string, string], [string, number][]][] = [
  ["PZ-CREA", "Crea tu pizza", "Crea tu pizza", "Incluye queso mozzarella y 2 ingredientes a elección (anótalos en la nota para cocina): jamón, salame, pepperoni, tocino, cheddar, carne, pollo, chorizo, aceitunas, salsa BBQ, maíz dulce, piña, champiñones, pimiento, cebolla o tomate. Ingrediente adicional según el tamaño.", ["3,00", "6,00", "12,00", "16,00"], [["TOM", 80], ["QUE", 150]]],
  ["PZ-AMER", "Americana", "Fusión", "Pomodoro, mozzarella suizo, jamón, pepperoni y tocino.", ["3,25", "6,50", "13,50", "17,50"], [["TOM", 80], ["QUE", 140], ["JAM", 50], ["PEP", 40], ["TOC", 40]]],
  ["PZ-HAWA", "Hawaiana", "Fusión", "Pomodoro, mozzarella suizo, jamón y piña.", ["3,00", "6,00", "12,00", "16,00"], [["TOM", 80], ["QUE", 140], ["JAM", 70], ["PIN", 60]]],
  ["PZ-MEXI", "Mexicana", "Fusión", "Pomodoro, mozzarella suizo, chili con carne, pico de gallo y nachos.", ["3,50", "7,00", "14,00", "18,00"], [["TOM", 80], ["QUE", 130], ["CHILI", 80], ["PICO", 50], ["NACHO", 30]]],
  ["PZ-FUGA", "Fugazza", "Fusión", "Pomodoro, mozzarella suizo, tomate, cebolla y orégano.", ["3,00", "6,00", "12,00", "16,00"], [["TOM", 80], ["QUE", 140], ["TOMF", 50], ["CEB", 50], ["ORE", 1]]],
  ["PZ-POLLOBBQ", "Pollo BBQ", "Especiales", "Pomodoro, mozzarella, cebolla, pollo, champiñones y salsa BBQ.", ["3,25", "6,50", "13,50", "17,50"], [["TOM", 60], ["QUE", 140], ["CEB", 30], ["POLLO", 80], ["CHA", 40], ["BBQ", 40]]],
  ["PZ-CARNEBBQ", "Carne BBQ", "Especiales", "Pomodoro, mozzarella, cebolla, carne de res, tocino y salsa BBQ.", ["3,25", "6,50", "13,50", "17,50"], [["TOM", 60], ["QUE", 140], ["CEB", 30], ["CARNE", 80], ["TOC", 40], ["BBQ", 40]]],
  ["PZ-CAMP", "Campestre", "Especiales", "Pomodoro, mozzarella suizo, champiñones, chorizo, pimientos y maíz dulce.", ["3,25", "6,50", "13,50", "17,50"], [["TOM", 80], ["QUE", 130], ["CHA", 40], ["CHOR", 50], ["PIM", 30], ["MAIZ", 40]]],
  ["PZ-SUPR", "Suprema", "Especiales", "Pomodoro, mozzarella, jamón, chorizo, tocino ahumado, cebolla, champiñón, pimientos y topping de queso cheddar.", ["3,75", "7,50", "15,00", "20,00"], [["TOM", 80], ["QUE", 140], ["JAM", 40], ["CHOR", 40], ["TOC", 40], ["CEB", 25], ["CHA", 30], ["PIM", 25], ["CHED", 40]]],
  ["PZ-RANCH", "Ranchera", "Clásicas", "Pomodoro, mozzarella suizo, salame ahumado y chorizo ranchero.", ["3,00", "6,00", "12,00", "16,00"], [["TOM", 80], ["QUE", 140], ["SALA", 50], ["CHOR", 50]]],
  ["PZ-MOZZ", "Mozzarella", "Clásicas", "Pomodoro, doble mozzarella suizo, albahaca y orégano.", ["3,00", "6,00", "12,00", "16,00"], [["TOM", 80], ["QUE", 250], ["ALBA", 3], ["ORE", 1]]],
  ["PZ-VEGE", "Vegetariana", "Clásicas", "Pomodoro, mozzarella, cebolla, pimientos, champiñones, aceitunas y tomate.", ["3,50", "7,00", "14,00", "18,00"], [["TOM", 80], ["QUE", 120], ["CEB", 30], ["PIM", 30], ["CHA", 40], ["ACEIT", 25], ["TOMF", 40]]],
  ["PZ-MARG", "Margarita", "Clásicas", "Pomodoro, mozzarella suizo, tomate, aceitunas verdes y orégano.", ["3,00", "6,00", "12,00", "16,00"], [["TOM", 80], ["QUE", 140], ["TOMF", 50], ["ACEIT", 25], ["ORE", 1]]],
];
// Ingredientes adicionales de la carta: precio por tamaño de la carta; insumo y gramos (Mediana) de DEMOSTRACIÓN.
const PRECIO_EXTRA: Record<Tam, string> = { P: "0,35", PQ: "0,75", M: "1,50", F: "2,00" };
const EXTRAS: [string, string, string, number][] = [
  ["EX-JAMON", "Jamón", "JAM", 40], ["EX-SALAME", "Salame", "SALA", 35], ["EX-PEPP", "Pepperoni", "PEP", 40], ["EX-TOCINO", "Tocino", "TOC", 35],
  ["EX-CHEDDAR", "Cheddar", "CHED", 40], ["EX-CARNE", "Carne", "CARNE", 50], ["EX-POLLO", "Pollo", "POLLO", 50], ["EX-CHORIZO", "Chorizo", "CHOR", 40],
  ["EX-ACEITUNAS", "Aceitunas", "ACEIT", 25], ["EX-BBQ", "Salsa BBQ", "BBQ", 30], ["EX-MAIZ", "Maíz dulce", "MAIZ", 35], ["EX-PINA", "Piña", "PIN", 40],
  ["EX-CHAMP", "Champiñones", "CHA", 40], ["EX-PIMIENTO", "Pimiento", "PIM", 30], ["EX-CEBOLLA", "Cebolla", "CEB", 30], ["EX-TOMATE", "Tomate", "TOMF", 40],
];
const MASA_PQ: Record<string, number> = { Tradicional: 200, Delgada: 145 }; // gramos de masa base (subreceta) para la Pequeña

(async () => {
  const prop = await sesion("propietaria");
  const { demostracion } = await prop<{ demostracion: boolean }>("/api/reportes");
  if (!demostracion) throw new Error("Bloqueado: el servidor no está en ambiente de demostración.");
  console.log(`Carta de Al Horno en ${BASE}`);
  const reaut = () => prop("/api/sesion", { accion: "reautenticar", clave: CLAVE });
  const importar = async (tipo: string, contenido: string) => {
    const v = await prop<{ puede_confirmar: boolean; sha256: string; filas: { accion: string; problemas: string[] }[]; generales: string[] }>("/api/datos", { accion: "previa", tipo, contenido });
    if (v.generales?.some((g) => /ya se importó/.test(g))) return "ya estaba";
    if (!v.puede_confirmar) throw new Error(`${tipo}: ${JSON.stringify(v.filas.flatMap((f) => f.problemas).concat(v.generales ?? [])).slice(0, 600)}`);
    if (v.filas.every((f) => f.accion === "sin_cambios")) return "sin cambios";
    await reaut();
    const r = await prop<Record<string, unknown>>("/api/datos", { accion: "confirmar", tipo, contenido, sha256: v.sha256 });
    return JSON.stringify(r.resultado ?? r).slice(0, 200);
  };

  // 1. Insumos nuevos (costos de demostración)
  paso(`insumos de la carta: ${await importar("insumos", csv("origen;codigo;nombre;unidad;tipo;stock_minimo;costo_usd", INSUMOS.map(([c, n, u, t, m, k]) => ["demo", c, n, u, t, m, String(k).replace(".", ",")])))}`);

  // 2. Existencias de demostración: repone lo que no tenga lotes vigentes suficientes
  const inv = await prop<{ insumos: { id: string; codigo: string; unidad: string; costo_promedio: string | null; libre: string | null }[]; lotes: { insumo_id: string; disponible: string; caduca_en: string | null }[] }>("/api/inventario");
  const hoy = new Date().toISOString().slice(0, 10);
  const caduca = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
  let repuestos = 0;
  for (const i of inv.insumos) {
    const vigentes = inv.lotes.filter((l) => l.insumo_id === i.id && (!l.caduca_en || String(l.caduca_en).slice(0, 10) > hoy)).reduce((s, l) => s + Number(l.disponible), 0);
    const vig = Math.min(vigentes, Number(i.libre ?? vigentes)); // descuenta lo reservado por pedidos en curso
    const objetivo = i.unidad === "und" ? 150 : 20000;
    if (vig >= objetivo / 2) continue;
    await prop("/api/inventario", { accion: "ajuste", insumo_id: i.id, cantidad: objetivo, sentido: "entrada", motivo: "Existencias de demostración para la carta (ficticias)", caduca_en: i.unidad === "und" ? null : caduca });
    repuestos++;
  }
  paso(`existencias de demostración repuestas en ${repuestos} insumo(s)`);

  // 3. Menú de la carta en los 4 tamaños
  paso(`menú: ${await importar("menu", csv("origen;codigo;nombre;categoria;tipo_categoria;descripcion;tamano;precio_usd;usa_masa;admite_extras",
    CARTA.flatMap(([c, n, cat, d, pr]) => TAM.map((t, k) => ["demo", c, n, cat, "pizza", d, t, pr[k], "si", "si"]))))}`);

  // 4. Ingredientes adicionales con el precio de la carta por tamaño
  paso(`ingredientes adicionales: ${await importar("extras", csv("origen;codigo;nombre;tamano;precio_usd", EXTRAS.flatMap(([c, n]) => TAM.map((t) => ["demo", c, n, t, PRECIO_EXTRA[t]]))))}`);

  // 5. Recetas de demostración de las pizzas (entran como borrador por la carga de datos y se aprueban abajo)
  paso(`recetas de las pizzas (borrador): ${await importar("recetas", csv("origen;producto_codigo;tamano;insumo_codigo;cantidad;merma_pct",
    CARTA.flatMap(([c, , , , , comp]) => TAM.flatMap((t) => comp.map(([ins, g]) => ["demo", c, t, ins, String(Math.max(0.5, Math.round(g * ESC[t] * 10) / 10)).replace(".", ","), 0])))))}`);

  // 6. Recetas de masa, empaque e ingredientes adicionales que falten (Pequeña y extras nuevos), por la API de Recetas
  type R = { id: string; nombre: string; clase: string; producto: string | null; masa: string | null; extra: string | null; tamano: string | null; modalidad: string | null; aprobada: { id: string } | null; versiones: { id: string; estado: string }[] | null };
  let rec = await prop<{ recetas: R[]; insumos: { id: string; codigo: string }[]; masas: { id: string; nombre: string }[]; extras: { id: string; nombre: string }[]; tamanos: { id: string; nombre: string }[] }>("/api/recetas");
  const insumo = (c: string) => rec.insumos.find((i) => i.codigo === c)!.id;
  const tam = (n: string) => rec.tamanos.find((t) => t.nombre === n)!.id;
  const nombreTam: Record<Tam, string> = { P: "Personal", PQ: "Pequeña", M: "Mediana", F: "Familiar" };
  const subMasa = rec.recetas.find((r) => r.clase === "subreceta" && /masa/i.test(r.nombre));
  if (!subMasa) throw new Error("Falta la subreceta de masa base.");
  const nueva = async (d: Record<string, unknown>, componentes: Record<string, unknown>[]) => {
    const { id } = await prop<{ id: string }>("/api/recetas", { accion: "crear_receta", ...d });
    const v = await prop<{ id?: string; version_id?: string }>("/api/recetas", { accion: "crear_version", receta_id: id, componentes, notas: "Receta de DEMOSTRACIÓN para la carta: cantidades ficticias, a definir con cocina." });
    return v;
  };
  let creadas = 0;
  for (const m of rec.masas) if (!rec.recetas.some((r) => r.clase === "masa" && r.masa === m.nombre && r.tamano === "Pequeña"))
    { await nueva({ nombre: `Masa ${m.nombre} PQ`, clase: "masa", masa_id: m.id, tamano_id: tam("Pequeña") }, [{ subreceta_id: subMasa.id, cantidad: MASA_PQ[m.nombre] ?? 180 }]); creadas++; }
  for (const mod of ["para_llevar", "retirar", "domicilio"]) if (!rec.recetas.some((r) => r.clase === "empaque" && r.tamano === "Pequeña" && r.modalidad === mod)) {
    const bol = rec.insumos.find((i) => i.codigo === "BOL");
    await nueva({ nombre: `Empaque PQ ${mod}`, clase: "empaque", tamano_id: tam("Pequeña"), modalidad: mod }, [{ insumo_id: insumo("CJQ"), cantidad: 1 }, ...(mod === "domicilio" && bol ? [{ insumo_id: bol.id, cantidad: 1 }] : [])]); creadas++;
  }
  for (const [, n, ins, g] of EXTRAS) {
    const ex = rec.extras.find((e) => e.nombre === n); if (!ex) throw new Error(`Falta el ingrediente adicional ${n}.`);
    for (const t of TAM) if (!rec.recetas.some((r) => r.clase === "extra" && r.extra === n && r.tamano === nombreTam[t]))
      { await nueva({ nombre: `${n} adicional ${t}`, clase: "extra", extra_id: ex.id, tamano_id: tam(nombreTam[t]) }, [{ insumo_id: insumo(ins), cantidad: Math.max(1, Math.round(g * ESC[t])) }]); creadas++; }
  }
  paso(`recetas de masa, empaque e ingredientes adicionales creadas: ${creadas}`);

  // 7. Aprobación (la hace la propietaria; aquí, la cuenta ficticia de propietaria) de los borradores de la carta
  rec = await prop("/api/recetas");
  const deCarta = new Set([...CARTA.map((c) => c[1]), ...EXTRAS.map((e) => e[1])]);
  let aprobadas = 0;
  for (const r of rec.recetas) {
    const propia = (r.clase === "producto" && deCarta.has(r.producto ?? "")) || (r.clase === "extra" && deCarta.has(r.extra ?? "")) || ((r.clase === "masa" || r.clase === "empaque") && r.tamano === "Pequeña");
    const borrador = r.versiones?.find((v) => v.estado === "borrador");
    if (propia && borrador) { await prop("/api/recetas", { accion: "aprobar", version_id: borrador.id }); aprobadas++; }
  }
  paso(`recetas aprobadas: ${aprobadas}`);

  // 8. Comprobación: cada pizza de la carta se puede vender en los 4 tamaños (simulación de fórmula, sin crear pedidos)
  const cat = await prop<{ productos: { id: string; codigo: string; nombre: string; variantes: { tamano_id: string; tamano: string; precio_centavos: number }[] }[]; masas: { id: string }[] }>("/api/catalogo");
  const fallas: string[] = [];
  for (const [c] of CARTA) {
    const p = cat.productos.find((x) => x.codigo === c);
    if (!p || p.variantes.length !== 4) { fallas.push(`${c}: ${p ? p.variantes.length : 0} tamaños`); continue; }
    for (const v of p.variantes) await prop("/api/recetas", { accion: "simular", producto_id: p.id, tamano_id: v.tamano_id, masa_id: cat.masas[0].id, modalidad: "para_llevar" }).catch((e) => fallas.push(`${p.nombre} ${v.tamano}: ${String(e.message).slice(0, 160)}`));
  }
  if (fallas.length) throw new Error("La carta quedó incompleta:\n  " + fallas.join("\n  "));
  paso(`las ${CARTA.length} pizzas tienen fórmula completa en los 4 tamaños (Personal, Pequeña, Mediana y Familiar)`);
  console.log(`Listo (${randomUUID().slice(0, 8)}). Nombres y precios de la carta; recetas, costos y existencias de demostración.`);
})().catch((e) => { console.error("✗", e.message); process.exit(1); });
