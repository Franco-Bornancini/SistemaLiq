// Genera backend/src/asistente/conocimiento/*.json a partir de las fuentes de verdad:
//   - frontend/src/ayuda/contenidos.ts   (ayuda por pantalla)
//   - docs/manual/manual-pruebas-vetria.html y docs/cuentas-y-roles.md   (para «cómo hago X»)
// El backend no importa nada del frontend en tiempo de ejecución (se despliegan por separado): se regenera con
//   npx ts-node src/asistente/generarConocimiento.ts
// y se commitea el resultado. No toca la base ni la red.

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const RAIZ = path.resolve(__dirname, "../../..");
const SALIDA = path.join(__dirname, "conocimiento");

// frontend/ es un paquete ESM y el backend es CommonJS: no se puede hacer require() directo. contenidos.ts es
// puro datos (sin imports), así que se transpila a CommonJS y se evalúa en memoria.
function cargarAyudas(): Record<string, unknown> {
  const fuente = fs.readFileSync(path.join(RAIZ, "frontend/src/ayuda/contenidos.ts"), "utf8");
  const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modulo: { exports: { AYUDAS?: Record<string, unknown> } } = { exports: {} };
  new Function("module", "exports", js)(modulo, modulo.exports);
  if (!modulo.exports.AYUDAS) throw new Error("contenidos.ts no exporta AYUDAS");
  return modulo.exports.AYUDAS;
}
const AYUDAS = cargarAyudas();

export interface SeccionManual {
  fuente: string;
  titulo: string;
  texto: string;
}

function htmlATexto(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<img[^>]*>/gi, " ")
    .replace(/<\/(p|li|tr|h\d|div|ul|ol|table)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function seccionesDeHtml(html: string, fuente: string): SeccionManual[] {
  const partes = html.split(/(?=<h[12][ >])/i);
  const out: SeccionManual[] = [];
  for (const p of partes) {
    const m = p.match(/^<h[12][^>]*>([\s\S]*?)<\/h[12]>/i);
    const titulo = m ? htmlATexto(m[1]) : "";
    const texto = htmlATexto(p.replace(/^<h[12][^>]*>[\s\S]*?<\/h[12]>/i, ""));
    if (titulo && texto.length > 60) out.push({ fuente, titulo, texto: texto.slice(0, 3500) });
  }
  return out;
}

function seccionesDeMarkdown(md: string, fuente: string): SeccionManual[] {
  return md.split(/^(?=#{2,3} )/m).map((p) => {
    const [linea, ...resto] = p.split("\n");
    return { fuente, titulo: linea.replace(/^#+\s*/, "").trim(), texto: resto.join("\n").trim().slice(0, 3500) };
  }).filter((s) => s.titulo && s.texto.length > 60);
}

const manual = [
  ...seccionesDeHtml(fs.readFileSync(path.join(RAIZ, "docs/manual/manual-pruebas-vetria.html"), "utf8"), "manual-de-pruebas"),
  ...seccionesDeMarkdown(fs.readFileSync(path.join(RAIZ, "docs/cuentas-y-roles.md"), "utf8"), "cuentas-y-roles"),
];

fs.mkdirSync(SALIDA, { recursive: true });
fs.writeFileSync(path.join(SALIDA, "ayuda.json"), JSON.stringify(AYUDAS, null, 1), "utf8");
fs.writeFileSync(path.join(SALIDA, "manual.json"), JSON.stringify(manual, null, 1), "utf8");
console.log(`ayuda.json: ${Object.keys(AYUDAS).length} pantallas · manual.json: ${manual.length} secciones`);
