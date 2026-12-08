// Carga sostenida y concurrencia (AHP-003 §5) contra un servidor LOCAL con base DESECHABLE.
// Mide percentiles reales; no simula éxitos. No usar contra producción.
//   AHP_URL=http://localhost:3200 npx tsx scripts/carga.ts
// Escenario (valores por defecto, ajustables por variables de entorno):
//  - SSE: N conexiones simultáneas de pantallas (caja/cocina) abiertas durante toda la prueba; se cuenta cuántas reciben
//    el aviso de cada pedido nuevo (difusión) y el retraso del aviso.
//  - Pedidos: W cajas en paralelo crean pedidos de mostrador durante D segundos; cada pedido se envía DOS veces a la vez
//    con la misma clave de idempotencia (doble toque o reintento de red): debe resultar UN solo pedido.
//  - Lectura: la pantalla de cocina se consulta en paralelo.
//  Al final verifica en la base que no hay pedidos duplicados por clave ni stock negativo.
import "./cargar-entorno";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { exigirDestinoDesechable } from "./guardia-bd";

const BASE = process.env.AHP_URL ?? "http://localhost:3200";
const SSE = Number(process.env.CARGA_SSE ?? 40), W = Number(process.env.CARGA_CAJAS ?? 8), D = Number(process.env.CARGA_SEG ?? 60);
// Pausa entre pedidos de cada caja. Las cajas de la prueba comparten la cuenta demo «caja», y el servidor limita a 240
// escrituras por minuto y usuario (src/server/http.ts): con 8 cajas, 2 envíos y 5 s se queda en ~192/min. Con
// CARGA_PAUSA_MS=0 se mide el limitador, no la capacidad.
const PAUSA = Number(process.env.CARGA_PAUSA_MS ?? 5000);
const H = { "x-ahp": "1", "content-type": "application/json", origin: BASE };

async function sesion(cuenta: string) {
  const r = await fetch(`${BASE}/api/sesion`, { method: "POST", headers: H, body: JSON.stringify({ email: `${cuenta}@demo.alhorno.test`, clave: "PruebaLocal-2026" }) });
  if (!r.ok) throw new Error(`ingreso ${cuenta}: ${r.status}`);
  return r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]) : NaN; };
const resumen = (xs: number[]) => ({ n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), p99: pct(xs, 99), max: Math.round(Math.max(...xs)) });

async function main() {
  const url = process.env.DATABASE_URL_MIGRACION ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL_MIGRACION para verificar la base");
  { // nunca contra una base que no esté marcada como desechable (misma guardia que el reinicio de bases)
    const g = new Client({ connectionString: url }); await g.connect();
    try { await exigirDestinoDesechable(g, url, new URL(url).pathname.slice(1)); } finally { await g.end(); } }
  const [caja, cocina] = await Promise.all([sesion("caja"), sesion("cocina")]);
  const cat = await (await fetch(`${BASE}/api/catalogo`, { headers: { ...H, cookie: caja } })).json();
  const bebida = cat.productos.find((p: { codigo: string }) => p.codigo?.startsWith("BE")) ?? cat.productos[0];
  const pizza = cat.productos.find((p: { codigo: string }) => p.codigo === "PZ-MARG");
  const item = (p: { id: string; variantes: { tamano_id: string | null }[]; usa_masa?: boolean }) => ({ producto_id: p.id, tamano_id: p.variantes[0].tamano_id, masa_id: p.usa_masa === false ? null : cat.masas[0]?.id ?? null, extras: [], cantidad: 1 });

  // SSE abiertas
  // el aviso SSE puede llegar ANTES que la respuesta HTTP (se emite al confirmar la transacción): se guarda la primera
  // llegada por pedido y el retraso se calcula al final contra el instante en que se envió la solicitud
  const creadoEn = new Map<string, number>(); const llegada = new Map<string, number>(); let recibidos = 0, sseErrores = 0;
  const ctrl = new AbortController();
  const abiertas = await Promise.all(Array.from({ length: SSE }, async (_, i) => {
    try {
      const r = await fetch(`${BASE}/api/eventos`, { headers: { cookie: i % 2 ? cocina : caja, accept: "text/event-stream" }, signal: ctrl.signal });
      if (!r.ok || !r.body) { sseErrores++; return false; }
      (async () => { const dec = new TextDecoder(); let buf = "";
        try { for await (const ch of r.body as unknown as AsyncIterable<Uint8Array>) { buf += dec.decode(ch, { stream: true });
          let k; while ((k = buf.indexOf("\n\n")) >= 0) { const ev = buf.slice(0, k); buf = buf.slice(k + 2);
            const m = /event: pedido\ndata: (.*)/.exec(ev); if (m) { recibidos++; const id = JSON.parse(m[1]).id; if (!llegada.has(id)) llegada.set(id, performance.now()); } } } } catch { /* abortado */ } })();
      return true;
    } catch { sseErrores++; return false; }
  }));

  // pedidos en paralelo con doble envío idempotente
  const lat: number[] = [], latCocina: number[] = []; const estados: Record<string, number> = {}; let duplicadosApi = 0, creados = 0;
  const fin = Date.now() + D * 1000;
  await Promise.all([
    ...Array.from({ length: W }, async (_, w) => {
      while (Date.now() < fin) {
        const clave = randomUUID();
        const cuerpo = JSON.stringify({ canal: "mostrador", modalidad: "para_llevar", items: [item(w % 2 ? bebida : pizza)], nombre_cliente: `Carga ${w}`, clave_idempotencia: clave });
        const t0 = performance.now();
        const rs = await Promise.all([0, 1].map(() => fetch(`${BASE}/api/pedidos`, { method: "POST", headers: { ...H, cookie: caja }, body: cuerpo }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }))));
        lat.push(performance.now() - t0);
        for (const r of rs) { const k = r.s < 300 ? String(r.s) : `${r.s} ${r.j.codigo ?? ""}`.trim(); estados[k] = (estados[k] ?? 0) + 1; }
        const ids = new Set(rs.filter((r) => r.s < 300).map((r) => r.j.id));
        if (ids.size > 1) duplicadosApi++;
        for (const id of ids) { creados++; if (!creadoEn.has(id)) creadoEn.set(id, t0); }
        await new Promise((r) => setTimeout(r, PAUSA));
      }
    }),
    (async () => { while (Date.now() < fin) { const t0 = performance.now(); await fetch(`${BASE}/api/cocina`, { headers: { ...H, cookie: cocina } }); latCocina.push(performance.now() - t0); await new Promise((r) => setTimeout(r, 250)); } })(),
  ]);
  await new Promise((r) => setTimeout(r, 2000)); ctrl.abort();
  const avisos = [...creadoEn].flatMap(([id, t0]) => (llegada.has(id) ? [llegada.get(id)! - t0] : []));

  const c = new Client({ connectionString: url }); await c.connect();
  const dup = (await c.query("select count(*)::int n from (select clave_idempotencia from pedidos where clave_idempotencia is not null group by 1 having count(*) > 1) x")).rows[0].n;
  const neg = (await c.query("select count(*)::int n from insumos where existencia < 0 or reservado > existencia")).rows[0].n;
  const conexiones = (await c.query("select count(*)::int n from pg_stat_activity where datname = current_database()")).rows[0].n;
  await c.end();

  const informe = {
    fecha: new Date().toISOString(), servidor: BASE, parametros: { sse: SSE, cajas: W, segundos: D, pausa_ms: PAUSA },
    sse: { abiertas: abiertas.filter(Boolean).length, errores: sseErrores, avisos_recibidos: recibidos, esperados_aprox: creados * abiertas.filter(Boolean).length, retraso_aviso_ms: resumen(avisos) },
    pedidos: { solicitudes: lat.length * 2, pedidos_unicos: creados, respuestas_por_estado: estados, latencia_doble_envio_ms: resumen(lat), ids_distintos_en_doble_envio: duplicadosApi },
    lectura_cocina_ms: resumen(latCocina),
    base: { claves_duplicadas: dup, insumos_negativos: neg, conexiones_postgres_al_final: conexiones },
  };
  console.log(JSON.stringify(informe, null, 1));
  // STOCK (409) es un rechazo de negocio correcto cuando se agotan insumos; cualquier otro error es una falla
  const otros = Object.keys(estados).filter((k) => !["200", "409 STOCK"].includes(k));
  if (dup || neg || duplicadosApi || otros.length) { console.error(`FALLA: duplicados=${dup} negativos=${neg} ids_distintos=${duplicadosApi} otros=${otros.join(",")}`); process.exit(1); }
}
main().catch((e) => { console.error(e); process.exit(1); });
