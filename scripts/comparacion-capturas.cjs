// Genera docs/capturas-ahp003/comparacion.md emparejando antes/ (v0.1, AHP-002) y despues/ (AHP-003) por nombre.
const fs = require("fs");
const D = "docs/capturas-ahp003";
const antes = new Set(fs.readdirSync(`${D}/antes`)), despues = fs.readdirSync(`${D}/despues`).sort();
const NOTAS = {
  "00-ingreso.png": "Panel carbón con horno ilustrado; ya no se muestra la contraseña de demostración (ni siquiera en local).",
  "01-panel.png": "Cifras honestas: «Ventas realizadas» (pedidos finalizados) separadas de «Pedidos recibidos»; resultado operativo «Incompleto» cuando faltan datos; gráfico rotulado como pedidos recibidos, no ventas.",
  "02-pos.png": "Buscador, categorías con icono, ilustraciones SVG rotuladas como demostración, comanda perforada con total grande; modalidades con icono fijo.",
  "05-cocina.png": "KDS: tablero de estado (preparación, horno, listos, retrasados, conexión e impresión), alta visibilidad y pantalla completa, botones grandes «Al horno» (brasa) y «Listo» (albahaca).",
  "07-tracker.png": "Tablero interno: retraso con palabra «Retrasado» además del color.",
  "14-finanzas.png": "Estado de resultados con IVA, base neta, costo real con faltantes, comisiones reales/estimadas, margen de contribución o «Incompleto».",
  "33-telefono-tracker-publico.png": "Tracker: recorrido ilustrado con estaciones discretas por estado REAL del servidor (se quitó la brasa que crecía con el tiempo).",
};
let md = `# Comparación antes / después (AHP-003)

- **Antes:** v0.1, AHP-002, punto de restauración \`claude/restauracion-ahp-002-v0.1\`. Capturas tomadas al inicio de AHP-003.
- **Después:** rediseño «Fuego & Masa». Tamaños: escritorio 1440×900 (pantallas 00–23), matriz \`m-\` en 1600×900, 1440×900, 1024×768, 768×1024 y 390×844 (teléfono), tablet y teléfono (30–33).
- Escenas nuevas sin equivalente «antes» (40–51): Tracker por modalidad, POS con pedido, pago pendiente, cocina con retrasos (escenificados en la base desechable), permisos, errores y vacíos.
- **El diseño no está aprobado.** Esto es evidencia para la revisión de Presidencia y de la propietaria (DESIGN.md §6).

`;
const pares = despues.filter((f) => antes.has(f)), nuevas = despues.filter((f) => !antes.has(f));
md += `## Pantallas con antes y después (${pares.length})\n\n| Pantalla | Antes | Después |\n|---|---|---|\n`;
for (const f of pares) md += `| \`${f.replace(".png", "")}\`${NOTAS[f] ? `<br>${NOTAS[f]}` : ""} | <img src="antes/${f}" width="360"> | <img src="despues/${f}" width="360"> |\n`;
md += `\n## Escenas nuevas (${nuevas.length})\n\n| Escena | Captura |\n|---|---|\n`;
for (const f of nuevas) md += `| \`${f.replace(".png", "")}\` | <img src="despues/${f}" width="420"> |\n`;
fs.writeFileSync(`${D}/comparacion.md`, md);
console.log(pares.length, nuevas.length);
