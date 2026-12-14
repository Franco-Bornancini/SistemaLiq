// Genera backend/src/asistente/conocimiento/*.json a partir de las fuentes de verdad:
//   - frontend/src/ayuda/contenidos.ts   (ayuda por pantalla)
//   - docs/manual/manual-pruebas-vetria.html y docs/cuentas-y-roles.md   (para «cómo hago X»)
// El backend no importa nada del frontend en tiempo de ejecución (se despliegan por separado): se regenera con
//   npx ts-node src/asistente/generarConocimiento.ts
// y se commitea el resultado. No toca la base ni la red.

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { BASES_CATALOGO, FUNCIONES, VARIABLES_ENTRADA } from "../motor/variables";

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

// Documentos de apoyo que se suman al manual (F1): el flujo de trabajo, el lenguaje de fórmulas del motor, la liquidación,
// la carga de legajos/novedades y las cuentas y roles. Se leen tal cual están en docs/ (la fuente de verdad es el doc).
const DOCS_MD: Array<[string, string]> = [
  ["docs/cuentas-y-roles.md", "cuentas-y-roles"],
  ["docs/flujo-de-trabajo-liquidacion.md", "flujo-de-trabajo"],
  ["docs/motor.md", "motor"],
  ["docs/liquidacion.md", "liquidacion"],
  ["docs/legajos-novedades-importacion.md", "legajos-novedades-importacion"],
  ["docs/modelo-dos-ramas.md", "equipo-y-empresas"],
];
const leerDoc = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), "utf8");

const manual = [
  ...seccionesDeHtml(leerDoc("docs/manual/manual-pruebas-vetria.html"), "manual-de-pruebas"),
  ...DOCS_MD.flatMap(([rel, fuente]) => seccionesDeMarkdown(leerDoc(rel), fuente)),
];

// --- Tablas del flujo de trabajo -> guías de tarea y problemas conocidos ---------------------------------------------
const sinMarcas = (t: string) => t.replace(/\*\*/g, "").replace(/`/g, "").replace(/\s+/g, " ").trim();

/** Filas de la primera tabla que aparece después del encabezado `titulo`. Devuelve las celdas sin formato. */
export function filasDeTabla(md: string, titulo: RegExp): string[][] {
  const lineas = md.split("\n");
  const i = lineas.findIndex((l) => /^#{2,4} /.test(l) && titulo.test(l));
  if (i < 0) return [];
  const filas: string[][] = [];
  let enTabla = false;
  for (const l of lineas.slice(i + 1)) {
    if (l.trim().startsWith("|")) {
      enTabla = true;
      const celdas = l.trim().replace(/^\||\|$/g, "").split("|").map(sinMarcas);
      if (celdas.every((c) => /^:?-{2,}:?$/.test(c))) continue; // separador
      filas.push(celdas);
    } else if (enTabla) break;
    else if (/^#{2,4} /.test(l)) break;
  }
  return filas.slice(1); // sin el encabezado
}

export interface GuiaTarea { paso: number; tarea: string; pantalla: string; quien: string; resultado: string }
export interface ProblemaConocido { mensaje: string; quePasa: string; queHacer: string }

export function generarGuiasYProblemas(flujoMd: string): { guias: GuiaTarea[]; problemas: ProblemaConocido[] } {
  const guias = filasDeTabla(flujoMd, /Los pasos/i)
    .filter((c) => c.length >= 5 && /^\d+$/.test(c[0]))
    .map((c) => ({ paso: Number(c[0]), tarea: c[1], pantalla: c[2], quien: c[3], resultado: c[4] }));
  const problemas = filasDeTabla(flujoMd, /Cuando algo no sale/i)
    .filter((c) => c.length >= 3)
    .map((c) => ({ mensaje: c[0].replace(/[«»]/g, "").trim(), quePasa: c[1], queHacer: c[2] }));
  return { guias, problemas };
}

// --- Glosario del motor (variables, funciones, bases) desde el código real ------------------------------------------
// Nombres de las bases: los mismos que siembra backend/prisma/seed.ts (BASES).
const NOMBRE_BASE: Record<string, string> = {
  JUBILACION: "Base aportes jubilatorios (SIPA)",
  INSSJP: "Base Ley 19.032 (INSSJP)",
  OBRA_SOCIAL: "Base obra social",
  CONTRIBUCIONES: "Base contribuciones patronales",
  ART: "Base ART",
  SINDICAL: "Base sindical",
  SAC: "Base SAC",
  GANANCIAS: "Base impuesto a las ganancias",
};

export function generarGlosario() {
  return {
    variablesDeEntrada: Object.fromEntries(Object.entries(VARIABLES_ENTRADA).map(([k, v]) => [k, { tipo: v.tipo, descripcion: v.descripcion }])),
    funciones: Object.keys(FUNCIONES),
    bases: Object.fromEntries(BASES_CATALOGO.map((b) => [b, NOMBRE_BASE[b] ?? b])),
    prefijos: {
      "c<codigo>": "Importe (ya redondeado) de otro concepto del recibo; vale 0 si ese concepto no aplicó.",
      "param.<clave>": "Parámetro del propio concepto: el del convenio, pisado por el de la empresa si lo hay.",
      "legal.<clave>": "Parámetro legal vigente a la fecha de las reglas (topes, alícuotas, detracción).",
      "escala.basico": "Básico de la escala salarial vigente de la categoría del legajo (alias: basico_escala).",
      "escala.<clave>": "Adicional de la escala salarial de la categoría.",
      "base.<CODIGO>": "Total acumulado de una base (jubilación, obra social, etc.) con los conceptos que la integran.",
      cantidad: "Resultado de la «fórmula de cantidad» del mismo concepto.",
    },
  };
}

function main() {
  const { guias, problemas } = generarGuiasYProblemas(leerDoc("docs/flujo-de-trabajo-liquidacion.md"));
  if (guias.length < 5 || problemas.length < 4) throw new Error(`Las tablas del flujo de trabajo cambiaron de forma (guías ${guias.length}, problemas ${problemas.length})`);
  fs.mkdirSync(SALIDA, { recursive: true });
  fs.writeFileSync(path.join(SALIDA, "ayuda.json"), JSON.stringify(AYUDAS, null, 1), "utf8");
  fs.writeFileSync(path.join(SALIDA, "manual.json"), JSON.stringify(manual, null, 1), "utf8");
  fs.writeFileSync(path.join(SALIDA, "guias.json"), JSON.stringify(guias, null, 1), "utf8");
  fs.writeFileSync(path.join(SALIDA, "problemas.json"), JSON.stringify(problemas, null, 1), "utf8");
  fs.writeFileSync(path.join(SALIDA, "glosario.json"), JSON.stringify(generarGlosario(), null, 1), "utf8");
  console.log(`ayuda.json: ${Object.keys(AYUDAS).length} pantallas · manual.json: ${manual.length} secciones · guias.json: ${guias.length} pasos · problemas.json: ${problemas.length} · glosario.json`);
}

if (require.main === module) main();
