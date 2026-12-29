// AHP-004 §8: plantillas, vista previa sin efectos, duplicados, confirmación por huella, regla de origen y permisos.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepararBase, actorDe, tx, cerrarPool } from "../support/base";
import { q, q1 } from "@/server/db";
import { confirmar, huella, normalizarCarga, plantillaCsv, plantillaXlsx, vistaPrevia, TIPOS } from "@/server/importacion";
import { leerXlsx } from "@/lib/exportar/xlsx-leer";
import type { Actor } from "@/server/seguridad/permisos";

let admin: Actor;
const cuenta = async (sql: string) => Number((await q1<{ n: string }>(sql))!.n);

beforeAll(async () => { await prepararBase(); admin = await actorDe("propietaria"); });
afterAll(cerrarPool);

describe("AHP-004 §8 plantillas", () => {
  it("cada tipo tiene plantilla Excel (instrucciones, datos, listas) y CSV, y la propia plantilla pasa la vista previa", async () => {
    for (const t of TIPOS) {
      const x = plantillaXlsx(t);
      const filas = leerXlsx(x);
      expect(filas[0][0]).toBe("origen");
      expect(filas[1][0]).toBe("demo"); // ejemplo ficticio solo en demostración
      expect(leerXlsx(x, "Instrucciones")[0][0]).toMatch(/Plantilla/);
      expect(x.toString("latin1")).toContain("PK");
      const csv = plantillaCsv(t);
      expect(csv.split("\n")[0].replace(/^﻿/, "").split(";")[0]).toBe("origen");
      // el xlsx subido y el csv se normalizan al mismo CSV canónico
      expect(huella(normalizarCarga({ xlsx_base64: x.toString("base64") }))).toBe(huella(normalizarCarga({ contenido: csv }).trim()));
    }
  });

  it("las listas desplegables quedan en la hoja de datos", () => {
    const x = plantillaXlsx("insumos");
    const { inflateRawSync } = require("node:zlib") as typeof import("node:zlib");
    // basta con comprobar que el XML de la hoja 2 contiene la validación de unidad
    const i = x.indexOf("xl/worksheets/sheet2.xml");
    expect(i).toBeGreaterThan(0);
    const ini = i - 30 >= 0 ? i - 30 : 0;
    const comp = x.readUInt32LE(ini + 18), d = ini + 30 + x.readUInt16LE(ini + 26) + x.readUInt16LE(ini + 28);
    const xml = inflateRawSync(x.subarray(d, d + comp)).toString("utf8");
    expect(xml).toContain('<dataValidation type="list"');
    expect(xml).toContain("&quot;g,ml,und&quot;");
  });
});

describe("AHP-004 §8 importación", () => {
  const INS = "origen;codigo;nombre;unidad;tipo;stock_minimo;costo_usd\ndemo;IMP-ACE;Aceite demo;ml;ingrediente;500;4,20\ndemo;IMP-CAJ;Caja demo;und;empaque;10;0,35\ndemo;IMP-ACE;Aceite repetido;ml;ingrediente;0;\ndemo;X;Mal;kg;otro;-1;abc";

  it("la vista previa no guarda nada y señala errores y duplicados del archivo", async () => {
    const antes = await cuenta("select count(*) n from insumos");
    const v = await vistaPrevia(admin, "insumos", INS);
    expect(await cuenta("select count(*) n from insumos")).toBe(antes);
    expect(v.resumen).toMatchObject({ total: 4, crear: 2, errores: 2 });
    expect(v.filas[2].problemas.join(" ")).toMatch(/repetido/);
    expect(v.filas[3].problemas.length).toBeGreaterThanOrEqual(4);
    expect(v.puede_confirmar).toBe(false);
    await expect(tx((t) => confirmar(t, admin, "insumos", INS, v.sha256))).rejects.toMatchObject({ codigo: "VALIDACION" });
    expect(await cuenta("select count(*) n from insumos")).toBe(antes);
  });

  it("confirma solo el mismo archivo, una sola vez, y detecta lo que ya existe", async () => {
    const ok = INS.split("\n").slice(0, 3).join("\n");
    const v = await vistaPrevia(admin, "insumos", ok);
    expect(v.puede_confirmar).toBe(true);
    await expect(tx((t) => confirmar(t, admin, "insumos", ok + "\n", "0".repeat(64)))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    const r = await tx((t) => confirmar(t, admin, "insumos", ok, v.sha256));
    expect(r).toMatchObject({ creados: 2, actualizados: 0 });
    const ace = await q1<{ costo_promedio: string; unidad: string }>("select costo_promedio, unidad from insumos where codigo='IMP-ACE'");
    expect(Number(ace!.costo_promedio)).toBeCloseTo(0.42, 6); // $4,20 por litro = 0,42 centavos por ml
    await expect(tx((t) => confirmar(t, admin, "insumos", ok, v.sha256))).rejects.toMatchObject({ codigo: "CONFLICTO" });
    const otra = await vistaPrevia(admin, "insumos", ok);
    expect(otra.generales.join(" ")).toMatch(/ya se importó/);
    // mismo contenido con un cambio: ahora es «sin cambios» o «actualizar» contra la base, nunca un duplicado
    const v2 = await vistaPrevia(admin, "insumos", ok.replace("Caja demo", "Caja demo grande"));
    expect(v2.filas.map((f) => f.accion)).toEqual(["sin_cambios", "actualizar"]);
    const reg = await q1<{ origen: string; filas: number; usuario_id: string }>("select origen, filas, usuario_id from importaciones where archivo_sha256=$1", [v.sha256]);
    expect(reg).toMatchObject({ origen: "demo", filas: 2, usuario_id: admin.usuarioId });
    expect(await cuenta("select count(*) n from bitacora where accion='datos.importar'")).toBeGreaterThan(0);
  });

  it("inventario inicial, menú, recetas en borrador, proveedores y comisiones de punta a punta", async () => {
    const pasos: [string, string][] = [
      ["inventario_inicial", "origen;insumo_codigo;cantidad;costo_usd;lote;caduca_en\ndemo;IMP-ACE;2000;4,00;INI-1;2027-03-01"],
      ["menu", "origen;codigo;nombre;categoria;tipo_categoria;descripcion;tamano;precio_usd;usa_masa;admite_extras\ndemo;IMP-PZ;Pizza importada demo;Importadas demo;pizza;;M;9,90;si;si\ndemo;IMP-PZ;Pizza importada demo;Importadas demo;pizza;;F;13,50;si;si"],
      ["recetas", "origen;producto_codigo;tamano;insumo_codigo;cantidad;merma_pct\ndemo;IMP-PZ;M;IMP-ACE;15;0\ndemo;IMP-PZ;M;IMP-CAJ;1;0"],
      ["proveedores", "origen;nombre;ruc;contacto;telefono;email\ndemo;Aceites Demo S.A.;;Ventas;;ventas@aceites.demo.test"],
      ["comisiones", "origen;canal;comision_pct;local_externo\ndemo;pedidosya;24,5;"],
    ];
    for (const [tipo, csv] of pasos) {
      const v = await vistaPrevia(admin, tipo, csv);
      expect(v.puede_confirmar, `${tipo}: ${JSON.stringify(v.filas.flatMap((f) => f.problemas).concat(v.generales))}`).toBe(true);
      await tx((t) => confirmar(t, admin, tipo, csv, v.sha256));
    }
    const ace = await q1<{ existencia: string }>("select existencia from insumos where codigo='IMP-ACE'");
    expect(Number(ace!.existencia)).toBe(2000);
    expect(await cuenta("select count(*) n from kardex k join insumos i on i.id=k.insumo_id where i.codigo='IMP-ACE' and k.tipo='inicial'")).toBe(1);
    expect(await cuenta("select count(*) n from precios p join productos pr on pr.id=p.producto_id where pr.codigo='IMP-PZ'")).toBe(2);
    const rec = await q<{ estado: string; n: string }>("select v.estado, (select count(*) from receta_componentes c where c.version_id=v.id) n from recetas r join receta_versiones v on v.receta_id=r.id join productos p on p.id=r.producto_id where p.codigo='IMP-PZ'");
    expect(rec).toEqual([{ estado: "borrador", n: "2" }]); // no descuenta inventario hasta que la propietaria la apruebe
    expect(Number((await q1<{ c: string }>("select comision_pct c from integraciones where canal='pedidosya'"))!.c)).toBe(24.5);
    // el mismo lote no se duplica
    const dup = await vistaPrevia(admin, "inventario_inicial", "origen;insumo_codigo;cantidad;costo_usd;lote;caduca_en\ndemo;IMP-ACE;5;4,00;INI-1;");
    expect(dup.filas[0].problemas.join(" ")).toMatch(/Ya existe el lote/);
  });

  it("ingredientes adicionales: precio por tamaño (los 4 de la carta), actualización sin duplicar y validaciones", async () => {
    const tamanos = await q<{ codigo: string; porciones: number; diametro_cm: number }>("select codigo, porciones, diametro_cm from tamanos order by orden");
    expect(tamanos.map((t) => `${t.codigo}:${t.porciones}:${t.diametro_cm}`)).toEqual(["P:4:16", "PQ:8:27", "M:12:37", "F:16:46"]);
    const csv = "origen;codigo;nombre;tamano;precio_usd\n" + [["P", "0,35"], ["PQ", "0,75"], ["M", "1,50"], ["F", "2,00"]].map(([t, p]) => `demo;EX-IMP-JAM;Jamón importado;${t};${p}`).join("\n");
    const v = await vistaPrevia(admin, "extras", csv);
    expect(v.puede_confirmar, JSON.stringify(v.filas.flatMap((f) => f.problemas))).toBe(true);
    expect(await cuenta("select count(*) n from extras where codigo='EX-IMP-JAM'")).toBe(0); // la vista previa no guarda
    expect(await tx((t) => confirmar(t, admin, "extras", csv, v.sha256))).toMatchObject({ extras_creados: 1 });
    const precios = await q<{ codigo: string; precio_centavos: string }>("select t.codigo, ep.precio_centavos from extra_precios ep join extras e on e.id=ep.extra_id join tamanos t on t.id=ep.tamano_id where e.codigo='EX-IMP-JAM' order by t.orden");
    expect(precios.map((p) => `${p.codigo}=${p.precio_centavos}`)).toEqual(["P=35", "PQ=75", "M=150", "F=200"]);
    const cambio = csv.replace("demo;EX-IMP-JAM;Jamón importado;F;2,00", "demo;EX-IMP-JAM;Jamón importado;F;2,25");
    const v2 = await vistaPrevia(admin, "extras", cambio);
    expect(v2.filas.every((f) => f.accion === "actualizar")).toBe(true);
    expect(await tx((t) => confirmar(t, admin, "extras", cambio, v2.sha256))).toMatchObject({ extras_actualizados: 1 });
    expect(await cuenta("select count(*) n from extras where codigo='EX-IMP-JAM'")).toBe(1);
    expect(await cuenta("select count(*) n from extra_precios ep join extras e on e.id=ep.extra_id where e.codigo='EX-IMP-JAM' and ep.precio_centavos=225")).toBe(1);
    const mal = await vistaPrevia(admin, "extras", "origen;codigo;nombre;tamano;precio_usd\ndemo;EX-IMP-X;Malo;XL;1\ndemo;EX-IMP-X;Malo;M;-1\ndemo;EX-IMP-X;Malo;M;1");
    expect(mal.puede_confirmar).toBe(false);
    expect(mal.filas.flatMap((f) => f.problemas).join(" ")).toMatch(/Tamaño «XL» no existe[\s\S]*Precio/);
  });

  it("usuarios: contraseña temporal que se muestra una vez, cambio obligatorio y solo correos ficticios en demostración", async () => {
    const real = await vistaPrevia(admin, "usuarios", "origen;email;nombre;rol\ndemo;persona@gmail.com;Alguien;caja");
    expect(real.filas[0].problemas.join(" ")).toMatch(/ficticios/);
    const prop = await vistaPrevia(admin, "usuarios", "origen;email;nombre;rol\ndemo;jefa@demo.alhorno.test;Jefa;propietaria");
    expect(prop.filas[0].accion).toBe("error");
    const csv = "origen;email;nombre;rol\ndemo;caja.importada@demo.alhorno.test;Caja Importada Demo;caja";
    const v = await vistaPrevia(admin, "usuarios", csv);
    const r = await tx((t) => confirmar(t, admin, "usuarios", csv, v.sha256)) as { temporales: { clave_temporal: string }[] };
    expect(r.temporales[0].clave_temporal).toMatch(/^(?=.*\d)(?=.*[a-zA-Z]).{14}$/);
    const u = await q1<{ debe_cambiar_clave: boolean }>("select debe_cambiar_clave from usuarios where email='caja.importada@demo.alhorno.test'");
    expect(u!.debe_cambiar_clave).toBe(true);
    const reg = await q1<{ resultado: unknown }>("select resultado from importaciones where tipo='usuarios' order by en desc limit 1");
    expect(JSON.stringify(reg!.resultado)).not.toContain(r.temporales[0].clave_temporal);
  });

  it("regla de origen: en demostración no entra «propietaria»; en el negocio no entra «demo»; no se mezclan", async () => {
    const prop = "origen;canal;comision_pct;local_externo\npropietaria;ubereats;30;";
    expect((await vistaPrevia(admin, "comisiones", prop)).generales.join(" ")).toMatch(/DEMOSTRACIÓN/);
    const mezcla = "origen;canal;comision_pct;local_externo\ndemo;ubereats;30;\npropietaria;pedidosya;20;";
    expect((await vistaPrevia(admin, "comisiones", mezcla)).generales.join(" ")).toMatch(/No se mezclan/);
    const antes = process.env.AHP_AMBIENTE;
    process.env.AHP_AMBIENTE = "produccion";
    try {
      const demo = await vistaPrevia(admin, "comisiones", "origen;canal;comision_pct;local_externo\ndemo;ubereats;30;");
      expect(demo.generales.join(" ")).toMatch(/no se cargan como datos del negocio/);
      expect(plantillaCsv("menu").trim().split("\n")).toHaveLength(1); // sin fila ficticia en el ambiente del negocio
      expect(leerXlsx(plantillaXlsx("menu"))).toHaveLength(1);
    } finally { if (antes === undefined) delete process.env.AHP_AMBIENTE; else process.env.AHP_AMBIENTE = antes; }
  });

  it("permisos: sin datos.importar o sin el permiso del módulo, nada", async () => {
    const caja = await actorDe("caja"), consulta = await actorDe("consulta");
    const csv = "origen;canal;comision_pct;local_externo\ndemo;ubereats;30;";
    await expect(vistaPrevia(caja, "comisiones", csv)).rejects.toMatchObject({ codigo: "PROHIBIDO" });
    await expect(vistaPrevia(consulta, "comisiones", csv)).rejects.toMatchObject({ codigo: "PROHIBIDO" });
    await expect(vistaPrevia(admin, "nada", csv)).rejects.toMatchObject({ codigo: "NO_ENCONTRADO" });
  });

  it("el lector de Excel rechaza archivos que no son .xlsx", () => {
    expect(() => normalizarCarga({ xlsx_base64: Buffer.from("hola").toString("base64") })).toThrow(/xlsx/);
  });
});

describe("carga de personas (por ejemplo, exportadas de Contífico)", () => {
  const CAB = "origen;tipo_persona;tipo_identificacion;identificacion;ruc_adicional;nombre;nombre_comercial;telefono;email;direccion;es_extranjero;es_proveedor;es_empleado\n";
  it("crea, marca «por revisar» las identificaciones inválidas, omite teléfonos y correos malos y rechaza consumidor final y repetidas", async () => {
    const csv = CAB
      + "demo;natural;cedula;0102030400;0102030400001;Persona Importada Uno Demo;;0991230001;uno@demo.alhorno.test;Calle 1;no;no;no\n"
      + "demo;natural;cedula;1710034066;;Persona Importada Mala Demo;;12;mal;;no;no;no\n"
      + "demo;juridica;ruc;1710034065001;;Empresa Importada Demo S.A.;Importada Demo;0991230002;;;no;si;no\n"
      + "demo;natural;cedula;9999999999;;CONSUMIDOR FINAL;;;;;no;no;no\n"
      + "demo;natural;cedula;0102030400;;Repetida en el archivo;;;;;no;no;no\n";
    const v = await vistaPrevia(admin, "personas", csv);
    expect(v.filas.map((f) => f.accion)).toEqual(["crear", "crear", "crear", "error", "error"]);
    expect(v.filas[1].resumen).toMatch(/por revisar.*teléfono omitido.*correo omitido/);
    const sinErrores = csv.split("\n").slice(0, 4).join("\n") + "\n";
    const v2 = await vistaPrevia(admin, "personas", sinErrores);
    expect(v2.puede_confirmar, JSON.stringify(v2.filas.flatMap((f) => f.problemas))).toBe(true);
    expect(await tx((t) => confirmar(t, admin, "personas", sinErrores, v2.sha256))).toMatchObject({ personas_creadas: 3, identificaciones_por_revisar: 1 });
    expect(await q1("select ruc_adicional, telefono, origen from clientes where identificacion='0102030400' and tipo_identificacion='cedula'")).toMatchObject({ ruc_adicional: "0102030400001", telefono: "0991230001", origen: "importacion" });
    expect(await q1("select identificacion_por_revisar, telefono, email from clientes where identificacion='1710034066'")).toMatchObject({ identificacion_por_revisar: true, telefono: null, email: null });
    expect(await q1("select tipo_persona, es_proveedor, nombre_comercial from clientes where identificacion='1710034065001' and nombre like 'Empresa Importada%'")).toMatchObject({ tipo_persona: "juridica", es_proveedor: true, nombre_comercial: "Importada Demo" });
  });

  it("una persona que ya existe solo se completa: no se borran su teléfono, dirección ni notas", async () => {
    await q("update clientes set direccion='Dirección propia', notas='Nota propia' where identificacion='0102030400' and tipo_identificacion='cedula'");
    const csv = CAB + "demo;natural;cedula;0102030400;;Persona Importada Uno Demo (nuevo nombre);;0991239999;;Otra dirección;no;no;no\n";
    const v = await vistaPrevia(admin, "personas", csv);
    expect(v.filas[0].accion).toBe("actualizar");
    expect(await tx((t) => confirmar(t, admin, "personas", csv, v.sha256))).toMatchObject({ personas_completadas: 1 });
    expect(await q1("select nombre, telefono, direccion, notas from clientes where identificacion='0102030400' and tipo_identificacion='cedula'"))
      .toMatchObject({ nombre: "Persona Importada Uno Demo (nuevo nombre)", telefono: "0991230001", direccion: "Dirección propia", notas: "Nota propia" });
  });
});
