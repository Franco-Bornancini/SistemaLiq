import type { TipoConcepto } from "./api";

// Fórmulas en palabras simples: mensajes de error sin jerga, lectura aproximada de una fórmula y
// ejemplos listos para copiar. La lectura es una ayuda: la expresión técnica es la que vale.

const MENSAJES: [RegExp, string | ((...m: string[]) => string)][] = [
  [/la función "(\w+)" no existe \(disponibles: ([^)]*)\)/g, (_, f, l) => `No existe la función «${f}». Podés usar: ${l}.`],
  [/(\w+)\(\) recibe (.+?) argumentos y se le pasaron (\d+)/g, (_, f, n, p) => `«${f}» necesita ${n} valores entre paréntesis y le pasaste ${p}.`],
  [/la variable "(.+?)" no existe/g, (_, v) => `«${v}» no es un dato que el sistema conozca. Revisá cómo está escrito o elegilo de la ayuda.`],
  [/el concepto no puede usarse a sí mismo \((.+?)\)/g, (_, v) => `Un concepto no puede usarse a sí mismo («${v}»).`],
  [/no existe un concepto con código (\w+) disponible desde este alcance \((.+?)\)/g, (_, c) => `No hay un concepto con código ${c} que puedas usar acá. Elegilo de la lista «Conceptos» de la ayuda.`],
  [/la base "(.+?)" no existe/g, (_, b) => `La base «${b}» no existe. Las bases disponibles están en la ayuda.`],
  [/"cantidad" solo se puede usar en la fórmula de un concepto que tenga fórmula de cantidad/g, "«cantidad» solo se usa en la fórmula cuando el concepto tiene un cálculo de cantidad (se escribe en el campo «Cantidad»)."],
  [/la condición tiene que ser una comparación o expresión lógica/g, "La condición tiene que ser una pregunta de sí o no, por ejemplo: ausencias_injustificadas == 0."],
  [/tiene que dar un número, no un booleano/g, "Tiene que dar un importe o una cantidad, no un sí/no. Las comparaciones (==, <, >) van en la condición."],
  [/la fórmula está vacía/g, "Falta escribir la fórmula."],
  [/número decimal incompleto/g, "Falta un dígito después del punto decimal (por ejemplo 0.5)."],
  [/número seguido de letras o de un segundo punto/g, "Hay un número pegado a letras o con dos puntos. Los decimales se escriben así: 0.05."],
  [/no se pueden encadenar comparaciones; usar y\/o/g, "No se pueden encadenar comparaciones (a < b < c): usá «y» u «o», por ejemplo a < b y b < c."],
  [/la expresión termina antes de tiempo/g, "La fórmula está incompleta: falta algo al final."],
  [/carácter no permitido "(.)"/g, (_, c) => `El carácter «${c}» no se puede usar. Los decimales van con punto y para comparar se usa ==.`],
  [/sobra "(.+?)"/g, (_, t) => `Sobra «${t}»: revisá los paréntesis y los operadores.`],
  [/"(.+?)" es una palabra reservada \(operador lógico\)/g, (_, t) => `«${t}» es una palabra reservada: solo sirve para combinar condiciones.`],
  [/no se esperaba "(.+?)"/g, (_, t) => `No se esperaba «${t}» en ese lugar: revisá que no falte un operador o un valor.`],
  [/ \(posición (\d+) de ".*?"\)/g, (_, n) => ` (cerca del carácter ${n})`],
  [/\bformulaCantidad: /g, "Cantidad: "],
  [/\bformula: /g, "Fórmula: "],
  [/\bcondicion: /g, "Condición: "],
];

/** Reescribe en palabras simples los mensajes del validador de fórmulas del backend. */
export function explicarError(mensaje: string): string {
  let m = mensaje;
  for (const [re, r] of MENSAJES) m = m.replace(re, r as never);
  return m;
}

const NOMBRES_DATOS: Record<string, string> = {
  anios_antiguedad: "años de antigüedad",
  meses_antiguedad: "meses de antigüedad",
  dias_periodo: "días del período",
  horas_semanales: "horas semanales",
  dias_trabajados: "días trabajados",
  horas_extra_50: "horas extra al 50 %",
  horas_extra_100: "horas extra al 100 %",
  ausencias_injustificadas: "ausencias injustificadas",
  ausencias_justificadas: "ausencias justificadas",
  dias_licencia_enfermedad: "días de licencia por enfermedad",
  dias_licencia_especial: "días de licencia especial",
  dias_vacaciones: "días de vacaciones",
  llegadas_tarde: "llegadas tarde",
  adelantos: "adelantos",
  descuentos_varios: "descuentos varios",
  adicionales_importe: "adicionales por novedad",
  basico_escala: "básico de la escala",
  cantidad: "cantidad",
};
const SIMBOLOS: [RegExp, string][] = [
  [/&&/g, " y "],
  [/\|\|/g, " o "],
  [/<=/g, "≤"],
  [/>=/g, "≥"],
  [/!=/g, "≠"],
  [/==/g, "="],
  [/\*/g, "×"],
  [/\//g, "÷"],
];
const palabras = (s: string) => s.replace(/_/g, " ");
const verdadero = (n: string) => n === "verdadero" || n === "falso";

/** Lectura aproximada de una fórmula: nombres de conceptos, datos y parámetros en lugar de códigos. */
export function explicarFormula(formula: string, nombresConcepto: Map<string, string>): string {
  const out = formula.replace(/[A-Za-z_][\w]*(?:\.[\w]+)*/g, (t) => {
    const concepto = /^c(\d\w*)$/.exec(t);
    if (concepto) return `«${nombresConcepto.get(concepto[1]) ?? `concepto ${concepto[1]}`}»`;
    if (t.startsWith("param.")) return `«${palabras(t.slice(6))}» (parámetro)`;
    if (t.startsWith("legal.")) return `«${palabras(t.slice(6))}» (valor legal)`;
    if (t === "escala.basico") return "«básico de la escala»";
    if (t.startsWith("escala.")) return `«${palabras(t.slice(7))}» (de la escala)`;
    if (t.startsWith("base.")) return `«base ${t.slice(5)}»`;
    if (NOMBRES_DATOS[t]) return `«${NOMBRES_DATOS[t]}»`;
    if (verdadero(t) || ["y", "o", "no", "si", "tope", "minimo", "maximo", "abs", "redondear"].includes(t)) return t;
    return t;
  });
  return SIMBOLOS.reduce((acc, [re, r]) => acc.replace(re, r), out).replace(/\s+/g, " ").trim();
}

export interface Ejemplo {
  titulo: string;
  texto: string;
  tipo: TipoConcepto;
  formula: string;
  condicion?: string;
  formulaCantidad?: string;
  /** Qué hay que cargar aparte para que funcione. */
  nota?: string;
}

export const EJEMPLOS: Ejemplo[] = [
  { titulo: "Antigüedad", texto: "1 % del básico por cada año de antigüedad", tipo: "REMUNERATIVO", formula: "basico_escala * 0.01 * anios_antiguedad" },
  {
    titulo: "Presentismo",
    texto: "8,33 % del básico, solo si no tiene ausencias injustificadas",
    tipo: "REMUNERATIVO",
    formula: "basico_escala * 0.0833",
    condicion: "ausencias_injustificadas == 0",
  },
  {
    titulo: "Horas extra al 50 %",
    texto: "El valor hora (básico ÷ 200) por 1,5, por las horas extra cargadas en novedades",
    tipo: "REMUNERATIVO",
    formula: "basico_escala / 200 * 1.5 * cantidad",
    formulaCantidad: "horas_extra_50",
  },
  { titulo: "Pago por días trabajados", texto: "El básico dividido 30, por los días trabajados", tipo: "REMUNERATIVO", formula: "basico_escala / 30 * dias_trabajados" },
  {
    titulo: "Monto fijo configurable",
    texto: "Un importe que se carga aparte como parámetro (por ejemplo un viático)",
    tipo: "NO_REMUNERATIVO",
    formula: "param.monto",
    nota: "Después cargá «monto» en la pestaña Sobrescrituras.",
  },
  { titulo: "Aporte jubilatorio", texto: "11 % de lo que integra la base jubilatoria", tipo: "APORTE", formula: "base.JUBILACION * 0.11" },
  {
    titulo: "Aporte con tope",
    texto: "11 % de la base jubilatoria, con un tope legal",
    tipo: "APORTE",
    formula: "tope(base.JUBILACION, legal.tope_base) * 0.11",
    nota: "Necesita un parámetro legal «tope_base» cargado en Parámetros legales.",
  },
  { titulo: "Descontar adelantos", texto: "Descuenta los adelantos cargados en novedades", tipo: "DESCUENTO", formula: "adelantos" },
  {
    titulo: "Adicional según un concepto",
    texto: "10 % de otro concepto (cambiá 0010 por su código)",
    tipo: "REMUNERATIVO",
    formula: "c0010 * 0.10",
  },
];
