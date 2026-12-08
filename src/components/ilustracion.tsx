// Ilustraciones ORIGINALES de producto (SVG generado, sin fotos ni recursos de terceros). Son de DEMOSTRACIÓN:
// representan los ingredientes que dice la descripción del producto, no la foto real del plato. Cuando el negocio
// entregue fotografías propias, se sustituyen aquí sin tocar el POS.
import { memo } from "react";

const semilla = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) % 10000) / 10000; };

type Topping = { forma: "disco" | "cuadro" | "tira" | "hoja" | "aro" | "gota"; color: string; borde?: string; n: number; t: number };
const TOPPINGS: [RegExp, Topping][] = [
  [/pepperoni|salami|chorizo/i, { forma: "disco", color: "#b3362a", borde: "#8a241c", n: 11, t: 7 }],
  [/jam[oó]n/i, { forma: "cuadro", color: "#e7a3a0", borde: "#c97f7b", n: 10, t: 7 }],
  [/pi[ñn]a/i, { forma: "cuadro", color: "#f4d35e", borde: "#d9b53a", n: 9, t: 5.5 }],
  [/champi/i, { forma: "gota", color: "#d8c3a5", borde: "#a68a64", n: 9, t: 5.5 }],
  [/pimient/i, { forma: "tira", color: "#3f8a4f", n: 9, t: 8 }],
  [/cebolla/i, { forma: "aro", color: "#b98bb5", n: 7, t: 5.5 }],
  [/or[eé]gano|albahaca|margarita/i, { forma: "hoja", color: "#3d6b4a", n: 7, t: 5 }],
];

function Pizza({ texto, tam }: { texto: string; tam: number }) {
  const r = semilla(texto);
  const capas = TOPPINGS.filter(([re]) => re.test(texto)).map(([, t]) => t);
  const piezas: React.ReactNode[] = [];
  capas.forEach((t, ci) => {
    for (let i = 0; i < t.n; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 28, x = 50 + Math.cos(a) * d, y = 50 + Math.sin(a) * d, rot = r() * 180, k = `${ci}-${i}`;
      if (t.forma === "disco") piezas.push(<circle key={k} cx={x} cy={y} r={t.t * .7} fill={t.color} stroke={t.borde} strokeWidth={1} />);
      else if (t.forma === "cuadro") piezas.push(<rect key={k} x={x - t.t / 2} y={y - t.t / 2} width={t.t} height={t.t} rx={1.2} fill={t.color} stroke={t.borde} strokeWidth={.8} transform={`rotate(${rot} ${x} ${y})`} />);
      else if (t.forma === "tira") piezas.push(<rect key={k} x={x - t.t / 2} y={y - 1.2} width={t.t} height={2.4} rx={1.2} fill={t.color} transform={`rotate(${rot} ${x} ${y})`} />);
      else if (t.forma === "aro") piezas.push(<circle key={k} cx={x} cy={y} r={t.t * .55} fill="none" stroke={t.color} strokeWidth={1.4} />);
      else if (t.forma === "gota") piezas.push(<path key={k} d={`M${x - 3} ${y + 2}a3 3 0 0 1 6 0z M${x - 1} ${y + 2}h2v2.4h-2z`} fill={t.color} stroke={t.borde} strokeWidth={.6} transform={`rotate(${rot} ${x} ${y})`} />);
      else piezas.push(<ellipse key={k} cx={x} cy={y} rx={t.t * .5} ry={t.t * .25} fill={t.color} transform={`rotate(${rot} ${x} ${y})`} />);
    }
  });
  const quemados = Array.from({ length: 9 }, (_, i) => { const a = r() * Math.PI * 2; return <circle key={i} cx={50 + Math.cos(a) * 41} cy={50 + Math.sin(a) * 41} r={1.4 + r() * 1.4} fill="#8c5a2b" opacity={.55} />; });
  const queso = Array.from({ length: 6 }, (_, i) => { const a = r() * Math.PI * 2, d = r() * 22; return <circle key={i} cx={50 + Math.cos(a) * d} cy={50 + Math.sin(a) * d} r={6 + r() * 5} fill="#fff6dc" opacity={.55} />; });
  return (
    <svg viewBox="0 0 100 100" width={tam} height={tam} aria-hidden="true">
      <circle cx="51" cy="53" r="46" fill="#211d19" opacity=".12" />
      <circle cx="50" cy="50" r="46" fill="#d9a35b" />
      <circle cx="50" cy="50" r="46" fill="none" stroke="#b97a3a" strokeWidth="2.5" />
      {quemados}
      <circle cx="50" cy="50" r="37" fill="#c0392b" />
      <circle cx="50" cy="50" r="35" fill="#f2d58b" />
      {queso}
      {piezas}
    </svg>
  );
}

function Bebida({ tam, texto }: { tam: number; texto: string }) {
  const agua = /agua/i.test(texto);
  return (
    <svg viewBox="0 0 100 100" width={tam} height={tam} aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill={agua ? "#dce8ef" : "#f6dfd9"} />
      <path d="M40 22h20v8l6 10v38a6 6 0 0 1-6 6H40a6 6 0 0 1-6-6V40l6-10z" fill={agua ? "#2d5873" : "#a52d25"} />
      <rect x="41" y="16" width="18" height="7" rx="2" fill="#211d19" />
      <rect x="34" y="50" width="32" height="16" fill="#fffcf7" opacity=".9" />
      <path d="M40 58h20" stroke={agua ? "#2d5873" : "#a52d25"} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function Complemento({ tam }: { tam: number }) {
  return (
    <svg viewBox="0 0 100 100" width={tam} height={tam} aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="#efe4d2" />
      <g transform="rotate(-18 50 50)">
        <rect x="18" y="40" width="64" height="22" rx="11" fill="#d9a35b" stroke="#b97a3a" strokeWidth="2" />
        {[30, 42, 54, 66].map((x) => <path key={x} d={`M${x} 43l6 16`} stroke="#8c5a2b" strokeWidth="2" strokeLinecap="round" opacity=".6" />)}
        {[26, 38, 50, 62, 72].map((x, i) => <circle key={x} cx={x} cy={49 + (i % 2) * 5} r="1.6" fill="#3d6b4a" />)}
      </g>
    </svg>
  );
}

export const IlustracionProducto = memo(function IlustracionProducto({ tipo, nombre, descripcion, tam = 88 }: { tipo: string; nombre: string; descripcion?: string; tam?: number }) {
  const texto = `${nombre} ${descripcion ?? ""}`;
  if (tipo === "pizza") return <Pizza texto={texto} tam={tam} />;
  if (tipo === "bebida") return <Bebida texto={texto} tam={tam} />;
  return <Complemento tam={tam} />;
});

/** Icono de categoría para las fichas del POS. */
export function IconoCategoria({ tipo }: { tipo: string }) {
  const d = tipo === "pizza" ? "M10 3l7 13H3z M8 10.5a.9.9 0 1 0 0 .01M11.5 12.5a.9.9 0 1 0 0 .01M10.2 8a.8.8 0 1 0 0 .01"
    : tipo === "bebida" ? "M7.5 3h5v2.5l1.5 2.5v9H6V8l1.5-2.5z" : "M4 12.5c0-2 2.5-3.5 6-3.5s6 1.5 6 3.5-2.5 3-6 3-6-1-6-3z";
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>;
}
