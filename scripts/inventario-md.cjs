// Convierte docs/qa-ahp003/inventario-botones.json (generado por tests/e2e/botones.spec.ts) en una tabla legible.
const fs = require("fs");
const d = JSON.parse(fs.readFileSync("docs/qa-ahp003/inventario-botones.json", "utf8"));
const roles = [...new Set(d.map((i) => i.rol))];
const rutas = [...new Set(d.map((i) => i.ruta))];
let md = "# Inventario de botones por rol (generado)\n\nGenerado por `tests/e2e/botones.spec.ts` contra la base desechable E2E. Cada sección permitida se abrió con clic, se recorrieron todas sus pestañas y se abrieron y cerraron con Escape los diálogos de acciones no destructivas. Las secciones no permitidas redirigen a «sin acceso». La cantidad de botones depende de los pedidos presentes en ese momento (por ejemplo, Despacho sin pedidos listos no muestra botones).\n\n";
md += "## Acceso por rol (✓ entra · — redirige a «sin acceso»)\n\n| Sección | " + roles.join(" | ") + " |\n|---|" + roles.map(() => ":-:").join("|") + "|\n";
for (const r of rutas) md += `| ${r} | ` + roles.map((rol) => (d.find((i) => i.rol === rol && i.ruta === r).permitido ? "✓" : "—")).join(" | ") + " |\n";
for (const rol of roles) {
  md += `\n## ${rol}\n\n| Sección | Pestañas | Botones visibles | Diálogos abiertos y cerrados (botones dentro) |\n|---|---|---|---|\n`;
  for (const i of d.filter((x) => x.rol === rol && x.permitido)) {
    const esc = (s) => s.replace(/\|/g, "/");
    md += `| ${i.ruta} | ${esc(i.pestanas.join(", ")) || "—"} | ${esc(i.botones.slice(0, 14).join(", ")) || "—"}${i.botones.length > 14 ? ` … (+${i.botones.length - 14})` : ""} | ${esc(i.dialogos.map((x) => `${x.boton} → ${x.botones.join("/")}`).join("; ")) || "—"} |\n`;
  }
}
fs.writeFileSync("docs/qa-ahp003/inventario-botones.md", md);
console.log("ok", d.length);
