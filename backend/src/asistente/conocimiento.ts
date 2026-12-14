// Ayuda por pantalla y manual, para armar el prompt y para la herramienta `ayuda_modulo`.
// Las fuentes son los JSON de ./conocimiento (se regeneran con generarConocimiento.ts desde
// frontend/src/ayuda/contenidos.ts, docs/manual y docs/cuentas-y-roles.md). Se importan como módulos para que
// `tsc` los copie a dist/.
import ayudaJson from "./conocimiento/ayuda.json";
import manualJson from "./conocimiento/manual.json";
import guiasJson from "./conocimiento/guias.json";
import problemasJson from "./conocimiento/problemas.json";
import glosarioJson from "./conocimiento/glosario.json";

interface Ayuda {
  titulo: string;
  resumen: string;
  paraQueSirve?: string;
  pasos?: string[];
  botones?: { nombre: string; detalle: string }[];
  quienPuede?: string;
  modalidad?: string;
  dudas?: { pregunta: string; respuesta: string }[];
  pestanas?: Record<string, Ayuda>;
}
interface SeccionManual { fuente: string; titulo: string; texto: string }

export interface GuiaTarea { paso: number; tarea: string; pantalla: string; quien: string; resultado: string }
export interface ProblemaConocido { mensaje: string; quePasa: string; queHacer: string }
export interface Glosario {
  variablesDeEntrada: Record<string, { tipo: string; descripcion: string }>;
  funciones: string[];
  bases: Record<string, string>;
  prefijos: Record<string, string>;
}

export interface Conocimiento {
  ayudas: Record<string, Ayuda>;
  manual: SeccionManual[];
  // F1 (generados desde docs/flujo-de-trabajo-liquidacion.md y el código del motor). Opcionales: un conocimiento de
  // prueba puede no traerlos.
  guias?: GuiaTarea[];
  problemas?: ProblemaConocido[];
  glosario?: Glosario;
}

export const CONOCIMIENTO: Conocimiento = {
  ayudas: ayudaJson as unknown as Record<string, Ayuda>,
  manual: manualJson as SeccionManual[],
  guias: guiasJson as GuiaTarea[],
  problemas: problemasJson as ProblemaConocido[],
  glosario: glosarioJson as Glosario,
};

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// "/liquidaciones/12/legajos/5" -> "/liquidaciones/:id/legajos/:idll" (la clave de ayuda de esa pantalla).
export function claveDePantalla(ruta: string | undefined, k: Conocimiento = CONOCIMIENTO): string | null {
  if (!ruta) return null;
  const limpia = ruta.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (k.ayudas[limpia]) return limpia;
  const segs = limpia.split("/");
  const candidatas = Object.keys(k.ayudas).filter((c) => {
    const cs = c.split("/");
    return cs.length === segs.length && cs.every((s, i) => s.startsWith(":") ? segs[i] !== "" : s === segs[i]);
  });
  // La más específica: la que tiene más segmentos fijos.
  candidatas.sort((a, b) => b.split("/").filter((s) => !s.startsWith(":")).length - a.split("/").filter((s) => !s.startsWith(":")).length);
  return candidatas[0] ?? null;
}

export function ayudaATexto(a: Ayuda, incluirPestanas = false): string {
  const l: string[] = [`${a.titulo}: ${a.resumen}`];
  if (a.paraQueSirve) l.push(`Para qué sirve: ${a.paraQueSirve}`);
  if (a.pasos?.length) l.push("Pasos:\n" + a.pasos.map((p, i) => `${i + 1}. ${p}`).join("\n"));
  if (a.botones?.length) l.push("Botones y campos:\n" + a.botones.map((b) => `- ${b.nombre}: ${b.detalle}`).join("\n"));
  if (a.quienPuede) l.push(`Quién puede: ${a.quienPuede}`);
  if (a.modalidad) l.push(`Según la modalidad: ${a.modalidad}`);
  if (a.dudas?.length) l.push("Dudas frecuentes:\n" + a.dudas.map((d) => `- ${d.pregunta} → ${d.respuesta}`).join("\n"));
  if (incluirPestanas && a.pestanas) for (const [id, p] of Object.entries(a.pestanas)) l.push(`[Pestaña ${id}] ${ayudaATexto(p)}`);
  return l.join("\n");
}

export function ayudaDePantalla(ruta: string | undefined, k: Conocimiento = CONOCIMIENTO): { clave: string; texto: string } | null {
  const clave = claveDePantalla(ruta, k);
  return clave ? { clave, texto: ayudaATexto(k.ayudas[clave], true) } : null;
}

const PALABRAS_VACIAS = new Set(["como", "para", "donde", "puedo", "hago", "hacer", "quiero", "tengo", "esta", "este", "esto", "que", "por", "con", "los", "las", "del", "una", "uno", "sus", "mis", "cual", "cuando", "sistema", "vetria"]);
function palabras(t: string): string[] {
  return [...new Set(sinTildes(t).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 3 && !PALABRAS_VACIAS.has(w)))];
}

// Búsqueda simple por palabras en el manual («cómo hago X»). Devuelve las secciones con más coincidencias.
export function buscarEnManual(consulta: string, max = 2, k: Conocimiento = CONOCIMIENTO): SeccionManual[] {
  const ws = palabras(consulta);
  if (ws.length === 0) return [];
  return k.manual
    .map((s) => {
      const titulo = sinTildes(s.titulo);
      const cuerpo = sinTildes(s.texto);
      const puntos = ws.reduce((p, w) => p + (titulo.includes(w) ? 3 : 0) + (cuerpo.includes(w) ? 1 : 0), 0);
      return { s, puntos };
    })
    .filter((x) => x.puntos >= 3)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, max)
    .map((x) => x.s);
}

// Búsqueda en la ayuda de TODAS las pantallas (para la herramienta).
export function buscarEnAyudas(consulta: string, max = 2, k: Conocimiento = CONOCIMIENTO): { clave: string; texto: string }[] {
  const ws = palabras(consulta);
  if (ws.length === 0) return [];
  return Object.entries(k.ayudas)
    .map(([clave, a]) => {
      const texto = ayudaATexto(a, true);
      const t = sinTildes(texto);
      const puntos = ws.reduce((p, w) => p + (sinTildes(a.titulo).includes(w) ? 3 : 0) + (t.includes(w) ? 1 : 0), 0);
      return { clave, texto, puntos };
    })
    .filter((x) => x.puntos >= 3)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, max);
}

// Guía de tarea: pasos del flujo de trabajo cuyo texto se parece a lo pedido (para «cómo hago X paso a paso»).
export function buscarGuias(consulta: string, max = 3, k: Conocimiento = CONOCIMIENTO): GuiaTarea[] {
  const ws = palabras(consulta);
  if (ws.length === 0 || !k.guias) return [];
  return k.guias
    .map((g) => {
      const t = sinTildes(`${g.tarea} ${g.pantalla}`);
      return { g, puntos: ws.reduce((p, w) => p + (t.includes(w) ? 1 : 0), 0) };
    })
    .filter((x) => x.puntos >= 1)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, max)
    .map((x) => x.g);
}

// Problema conocido a partir del mensaje de error de un legajo: coincide por el comienzo del texto.
export function buscarProblema(mensaje: string, k: Conocimiento = CONOCIMIENTO): ProblemaConocido | null {
  const m = sinTildes(mensaje);
  return (k.problemas ?? []).find((p) => m.startsWith(sinTildes(p.mensaje).replace(/[….]+$/, "").trim())) ?? null;
}
