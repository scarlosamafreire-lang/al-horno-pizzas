// Datos FICTICIOS e inequívocos para el entorno local de pruebas. Nada aquí es menú, precio, costo, cliente, RUC
// ni cuenta bancaria real de Al Horno: los precios y costos son de demostración y se reemplazan con los reales.
import "./cargar-entorno";
import type { PoolClient } from "pg";
import { pool, cerrarPool, transaccion } from "../src/server/db";
import { hashearClave } from "../src/server/seguridad/claves";
import { entradaLote } from "../src/server/inventario";
import { CONFIG_POR_DEFECTO, guardarConfig } from "../src/server/config";
import { CONFIG_FISCAL_DEMO, guardarConfigFiscal } from "../src/server/fiscal/configuracion";

import { ambiente } from "../src/lib/ambiente";

/** Contraseña de las cuentas ficticias. En local/test/e2e es la documentada en el manual; en la previsualización
 * privada (AHP_AMBIENTE=demo) es OBLIGATORIO definir AHP_CLAVE_DEMO con un valor propio no documentado. */
export function claveDemo(env = process.env) {
  const amb = ambiente(env);
  if (amb === "produccion") throw new Error("Semilla ficticia BLOQUEADA: AHP_AMBIENTE no indica un ambiente de desarrollo, pruebas o demostración.");
  if (amb === "demo") {
    const c = env.AHP_CLAVE_DEMO ?? "";
    if (c.length < 16 || c === "PruebaLocal-2026") throw new Error("En la previsualización (demo) define AHP_CLAVE_DEMO con 16+ caracteres propios; la contraseña documentada no se admite.");
    return c;
  }
  return env.AHP_CLAVE_DEMO || "PruebaLocal-2026";
}
export const CLAVE_DEMO = "PruebaLocal-2026";
export const USUARIOS_DEMO = [
  { email: "propietaria@demo.alhorno.test", nombre: "Eloísa Demo (propietaria)", rol: "propietaria" },
  { email: "admin@demo.alhorno.test", nombre: "Admin Demo", rol: "administracion" },
  { email: "caja@demo.alhorno.test", nombre: "Cajera Demo", rol: "caja" },
  { email: "cocina@demo.alhorno.test", nombre: "Cocinero Demo", rol: "cocina" },
  { email: "despacho@demo.alhorno.test", nombre: "Despacho Demo", rol: "despacho" },
  { email: "consulta@demo.alhorno.test", nombre: "Consulta Demo", rol: "consulta" },
] as const;

async function ins(tx: PoolClient, sql: string, p: unknown[]) { return (await tx.query(sql, p)).rows[0]; }

export async function sembrar(opciones: { conPedidos?: boolean } = {}) {
  const hash = await hashearClave(claveDemo());
  return transaccion(async (tx) => {
    const ya = await tx.query("select 1 from usuarios limit 1");
    if (ya.rowCount) throw new Error("La base ya tiene datos: usa npm run db:reset para empezar de cero.");
    const U: Record<string, string> = {};
    for (const u of USUARIOS_DEMO) U[u.rol] = (await ins(tx, "insert into usuarios(email,nombre,rol,clave_hash) values ($1,$2,$3,$4) returning id", [u.email, u.nombre, u.rol, hash])).id;

    await guardarConfig(tx, { ...CONFIG_POR_DEFECTO, nombre_comercial: "Al Horno Pizzas (DEMO)",
      transferencia: { banco: "Banco Ficticio Uno", tipo_cuenta: "Ahorros", numero: "000-DEMO-0000", titular: "TITULAR FICTICIO DE PRUEBAS", identificacion: "0000000000",
        instrucciones: "DATOS FICTICIOS DE PRUEBA. Envía el número de referencia de tu transferencia; caja la verifica en el banco antes de preparar." },
    }, U.propietaria);
    await guardarConfigFiscal(tx, CONFIG_FISCAL_DEMO);
    await tx.query("insert into impresoras(id, nombre) values ('caja','Impresora de caja (simulada)'), ('cocina','Impresora de cocina (simulada)')");
    await tx.query("insert into integraciones(canal, estado, notas) values ('whatsapp','simulador','Sin credenciales: simulador local, sin envío real'), ('pedidosya','simulador','Pendiente: NDA, credenciales y aprobación de PedidosYa'), ('ubereats','simulador','Pendiente: aprobación escrita de Uber y credenciales'), ('sri','simulador','Transporte simulado: sin transmisión al SRI'), ('banco','desactivada','Sin conector bancario: verificación manual por caja')");

    const cat = async (n: string, t: string, o: number) => (await ins(tx, "insert into categorias(nombre,tipo,orden) values ($1,$2,$3) returning id", [n, t, o])).id;
    const cPizza = await cat("Pizzas", "pizza", 1), cComp = await cat("Complementos", "complemento", 2), cBeb = await cat("Bebidas", "bebida", 3);
    const T: Record<string, string> = {};
    // Tamaños de la carta de Al Horno (docs/menu-al-horno.md): porciones y diámetro reales.
    for (const [c, n, p, d, o] of [["P", "Personal", 4, 16, 1], ["PQ", "Pequeña", 8, 27, 2], ["M", "Mediana", 12, 37, 3], ["F", "Familiar", 16, 46, 4]] as const) T[c] = (await ins(tx, "insert into tamanos(codigo,nombre,porciones,diametro_cm,orden) values ($1,$2,$3,$4,$5) returning id", [c, n, p, d, o])).id;
    const M: Record<string, string> = {};
    for (const [c, n] of [["TRAD", "Tradicional"], ["DELG", "Delgada"]]) M[c] = (await ins(tx, "insert into masas(codigo,nombre) values ($1,$2) returning id", [c, n])).id;

    // Insumos (unidad base) y lotes iniciales con costos de DEMOSTRACIÓN (centavos por unidad base)
    const I: Record<string, string> = {};
    const insumos: [string, string, string, string, number, number, number, string | null][] = [
      // codigo, nombre, unidad, tipo, minimo, cantidad inicial, costo (¢/unidad), caducidad (días)
      ["HAR", "Harina de trigo", "g", "ingrediente", 5000, 25000, 0.12, "120"],
      ["AGU", "Agua filtrada", "ml", "ingrediente", 5000, 40000, 0.005, null],
      ["LEV", "Levadura seca", "g", "ingrediente", 200, 1500, 1.2, "60"],
      ["SAL", "Sal", "g", "ingrediente", 300, 3000, 0.05, null],
      ["ACE", "Aceite de oliva", "ml", "ingrediente", 500, 4000, 0.9, "180"],
      ["TOM", "Tomate triturado", "g", "ingrediente", 3000, 15000, 0.3, "20"],
      ["ORE", "Orégano", "g", "ingrediente", 50, 500, 2.0, "200"],
      ["AJO", "Ajo", "g", "ingrediente", 100, 1000, 0.6, "25"],
      ["QUE", "Queso mozzarella", "g", "ingrediente", 4000, 18000, 0.85, "15"],
      ["PEP", "Pepperoni", "g", "ingrediente", 1000, 5000, 1.4, "30"],
      ["JAM", "Jamón", "g", "ingrediente", 1000, 4000, 1.1, "12"],
      ["PIN", "Piña en almíbar", "g", "ingrediente", 800, 3000, 0.5, "90"],
      ["CHA", "Champiñones", "g", "ingrediente", 600, 2500, 0.9, "6"],
      ["PIM", "Pimiento", "g", "ingrediente", 500, 2000, 0.4, "8"],
      ["CEB", "Cebolla", "g", "ingrediente", 500, 2500, 0.2, "20"],
      ["MAN", "Mantequilla", "g", "ingrediente", 300, 1500, 0.95, "40"],
      ["BAG", "Pan baguette", "und", "ingrediente", 10, 40, 45, "3"],
      ["GAS", "Gaseosa 500 ml", "und", "bebida", 24, 96, 55, "240"],
      ["H2O", "Agua embotellada 500 ml", "und", "bebida", 24, 72, 25, "365"],
      ["CJP", "Caja pizza personal", "und", "empaque", 30, 150, 18, null],
      ["CJQ", "Caja pizza pequeña", "und", "empaque", 30, 150, 21, null],
      ["CJM", "Caja pizza mediana", "und", "empaque", 30, 150, 24, null],
      ["CJF", "Caja pizza familiar", "und", "empaque", 30, 150, 32, null],
      ["BOL", "Bolsa de entrega", "und", "empaque", 30, 200, 6, null],
    ];
    for (const [cod, nom, uni, tipo, min, cant, costo, cad] of insumos) {
      I[cod] = (await ins(tx, "insert into insumos(codigo,nombre,unidad,tipo,stock_minimo) values ($1,$2,$3,$4,$5) returning id", [cod, nom, uni, tipo, min])).id;
      const caduca = cad ? new Date(Date.now() + Number(cad) * 86_400_000).toISOString().slice(0, 10) : null;
      await entradaLote(tx, { insumo_id: I[cod], cantidad: cant, costo_unitario: costo, codigo: `DEMO-${cod}-001`, caduca_en: caduca, tipo: "inicial", motivo: "Inventario inicial ficticio (demo)", usuario_id: U.propietaria });
    }

    const prod = async (codigo: string, nombre: string, desc: string, cat: string, usaT: boolean, usaM: boolean, ext: boolean, o: number) =>
      (await ins(tx, "insert into productos(codigo,nombre,descripcion,categoria_id,usa_tamano,usa_masa,admite_extras,orden) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id", [codigo, nombre, desc, cat, usaT, usaM, ext, o])).id;
    const P: Record<string, string> = {};
    P.MARG = await prod("PZ-MARG", "Margarita", "Salsa de tomate de la casa, mozzarella y orégano.", cPizza, true, true, true, 1);
    P.PEPP = await prod("PZ-PEPP", "Pepperoni", "Mozzarella y pepperoni.", cPizza, true, true, true, 2);
    P.HAWA = await prod("PZ-HAWA", "Hawaiana", "Jamón y piña.", cPizza, true, true, true, 3);
    P.VEGE = await prod("PZ-VEGE", "Vegetariana", "Champiñones, pimiento y cebolla.", cPizza, true, true, true, 4);
    P.PAN = await prod("CP-PANAJO", "Pan de ajo", "Baguette con mantequilla de ajo.", cComp, false, false, false, 1);
    P.GAS = await prod("BB-GAS500", "Gaseosa 500 ml", "Bebida fría.", cBeb, false, false, false, 1);
    P.H2O = await prod("BB-AGUA500", "Agua 500 ml", "Sin gas.", cBeb, false, false, false, 2);
    // PRECIOS DE DEMOSTRACIÓN (no son precios comerciales de Al Horno)
    const precios: [string, string | null, number][] = [
      ["MARG", "P", 650], ["MARG", "PQ", 850], ["MARG", "M", 1050], ["MARG", "F", 1450], ["PEPP", "P", 750], ["PEPP", "PQ", 950], ["PEPP", "M", 1200], ["PEPP", "F", 1650],
      ["HAWA", "P", 750], ["HAWA", "PQ", 950], ["HAWA", "M", 1200], ["HAWA", "F", 1650], ["VEGE", "P", 700], ["VEGE", "PQ", 900], ["VEGE", "M", 1150], ["VEGE", "F", 1550],
      ["PAN", null, 350], ["GAS", null, 150], ["H2O", null, 100],
    ];
    for (const [p, t, c] of precios) await tx.query("insert into precios(producto_id,tamano_id,precio_centavos) values ($1,$2,$3)", [P[p], t ? T[t] : null, c]);
    const E: Record<string, string> = {};
    for (const [c, n] of [["EX-QUESO", "Queso extra"], ["EX-PEPP", "Pepperoni extra"], ["EX-CHAMP", "Champiñones extra"]]) E[c] = (await ins(tx, "insert into extras(codigo,nombre) values ($1,$2) returning id", [c, n])).id;
    for (const [e, p, q, m, f] of [["EX-QUESO", 100, 125, 150, 200], ["EX-PEPP", 120, 150, 180, 240], ["EX-CHAMP", 80, 100, 120, 160]] as const)
      for (const [t, v] of [["P", p], ["PQ", q], ["M", m], ["F", f]] as const) await tx.query("insert into extra_precios values ($1,$2,$3)", [E[e], T[t], v]);

    // Recetas (fórmulas de EJEMPLO para pruebas; las reales las configura la propietaria)
    const receta = async (nombre: string, clase: string, o: { producto?: string; masa?: string; extra?: string; tamano?: string; modalidad?: string }, comps: [string, number, number?][], rend = 1, unidad = "und") => {
      const r = (await ins(tx, "insert into recetas(nombre,clase,producto_id,masa_id,extra_id,tamano_id,modalidad) values ($1,$2,$3,$4,$5,$6,$7) returning id",
        [nombre, clase, o.producto ?? null, o.masa ?? null, o.extra ?? null, o.tamano ?? null, o.modalidad ?? null])).id;
      const v = (await ins(tx, "insert into receta_versiones(receta_id,version,rendimiento,rendimiento_unidad,creado_por) values ($1,1,$2,$3,$4) returning id", [r, rend, unidad, U.propietaria])).id;
      for (const [k, cant, merma] of comps) {
        const esSub = k.startsWith("SUB:");
        await tx.query("insert into receta_componentes(version_id,insumo_id,subreceta_id,cantidad,merma_pct) values ($1,$2,$3,$4,$5)", [v, esSub ? null : I[k], esSub ? SUB[k.slice(4)] : null, cant, merma ?? 0]);
      }
      await tx.query("update receta_versiones set estado='aprobada', aprobado_por=$2, aprobado_en=now() where id=$1", [v, U.propietaria]);
      return r;
    };
    const SUB: Record<string, string> = {};
    SUB.MASA = await receta("Masa base (subreceta demo)", "subreceta", {}, [["HAR", 600], ["AGU", 360], ["LEV", 10], ["SAL", 12], ["ACE", 18]], 1000, "g");
    SUB.SALSA = await receta("Salsa de tomate base (subreceta demo)", "subreceta", {}, [["TOM", 1000, 3], ["ORE", 5], ["SAL", 6], ["AJO", 10], ["ACE", 20]], 1000, "g");
    const gramos = { TRAD: { P: 150, PQ: 200, M: 250, F: 380 }, DELG: { P: 110, PQ: 145, M: 180, F: 280 } } as const;
    for (const m of ["TRAD", "DELG"] as const) for (const t of ["P", "PQ", "M", "F"] as const) await receta(`Masa ${m} ${t}`, "masa", { masa: M[m], tamano: T[t] }, [["SUB:MASA", gramos[m][t]]]);
    const esc = { P: 0.6, PQ: 0.8, M: 1, F: 1.5 } as const;
    const pizzas: Record<string, [string, number][]> = {
      MARG: [["SUB:SALSA", 80], ["QUE", 150], ["ORE", 1]],
      PEPP: [["SUB:SALSA", 80], ["QUE", 140], ["PEP", 60]],
      HAWA: [["SUB:SALSA", 80], ["QUE", 140], ["JAM", 70], ["PIN", 60]],
      VEGE: [["SUB:SALSA", 80], ["QUE", 120], ["CHA", 50], ["PIM", 30], ["CEB", 30]],
    };
    for (const [p, comps] of Object.entries(pizzas)) for (const t of ["P", "PQ", "M", "F"] as const)
      await receta(`${p} ${t}`, "producto", { producto: P[p], tamano: T[t] }, comps.map(([k, c]) => [k, Math.round(c * esc[t] * 10) / 10]));
    await receta("Pan de ajo", "producto", { producto: P.PAN }, [["BAG", 1], ["MAN", 20], ["AJO", 5]]);
    await receta("Gaseosa", "producto", { producto: P.GAS }, [["GAS", 1]]);
    await receta("Agua", "producto", { producto: P.H2O }, [["H2O", 1]]);
    const extrasRec: Record<string, [string, number]> = { "EX-QUESO": ["QUE", 60], "EX-PEPP": ["PEP", 40], "EX-CHAMP": ["CHA", 40] };
    for (const [e, [k, c]] of Object.entries(extrasRec)) for (const t of ["P", "PQ", "M", "F"] as const) await receta(`${e} ${t}`, "extra", { extra: E[e], tamano: T[t] }, [[k, Math.round(c * esc[t])]]);
    for (const t of ["P", "PQ", "M", "F"] as const) for (const mod of ["para_llevar", "retirar", "domicilio"]) {
      const caja = { P: "CJP", PQ: "CJQ", M: "CJM", F: "CJF" }[t];
      await receta(`Empaque ${t} ${mod}`, "empaque", { tamano: T[t], modalidad: mod }, mod === "domicilio" ? [[caja, 1], ["BOL", 1]] : [[caja, 1]]);
    }

    for (const [n, r] of [["Distribuidora Ficticia de Lácteos", "0000000000001"], ["Molinos Demo S.A.", null], ["Empaques de Prueba", null]]) await tx.query("insert into proveedores(nombre, ruc, notas) values ($1,$2,'Proveedor FICTICIO de pruebas')", [n, r]);
    const clientes = [["Cliente Demo Uno", "+593990000001", true], ["Cliente Demo Dos", "+593990000002", false], ["Cliente Demo Tres", "+593990000003", true]] as const;
    for (const [n, t, c] of clientes) await tx.query("insert into clientes(nombre, telefono, consentimiento_marketing, consentimiento_en, notas) values ($1,$2,$3, case when $3 then now() end, 'Cliente FICTICIO')", [n, t, c]);
    await tx.query("insert into promociones(codigo, descripcion, tipo, valor, minimo_centavos, inicia_en, termina_en, usos_maximos) values ('DEMO10','Cupón de prueba 10 % (ficticio)','porcentaje',10,1000,current_date - 1, current_date + 60, 100)");
    await tx.query(`insert into mapeos_externos(canal, codigo_externo, producto_id, tamano_id) values
      ('pedidosya','PY-MARG-M',$1,$2), ('pedidosya','PY-PEPP-F',$3,$4), ('pedidosya','PY-GAS',$5,null),
      ('ubereats','UE-marg-mediana',$1,$2), ('ubereats','UE-pepp-familiar',$3,$4), ('ubereats','UE-gaseosa',$5,null)`, [P.MARG, T.M, P.PEPP, T.F, P.GAS]);
    await tx.query("insert into mapeos_externos(canal, codigo_externo, extra_id) values ('pedidosya','PY-EXQ',$1), ('ubereats','UE-extra-queso',$1)", [E["EX-QUESO"]]);
    return { usuarios: U, productos: P, tamanos: T, masas: M, extras: E, insumos: I, opciones };
  });
}

if (process.argv[1]?.endsWith("semilla.ts")) {
  sembrar().then(() => { console.log(`Semilla ficticia cargada. Usuarios demo (${USUARIOS_DEMO.map((u) => u.email).join(", ")}) con la contraseña local documentada en docs/manual.md.`); return cerrarPool(); },
    async (e) => { console.error(e.message); await pool().end(); process.exit(1); });
}
