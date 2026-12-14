// Formato Excel de convenios (VETRIA-CONVENIO). Especificación: docs/convenios-excel-formato.md.
// Este archivo es la única fuente de nombres de hojas, columnas y listas: lo usan el escritor
// (plantilla / exportación), el lector (importación) y las pruebas. Sin acceso a la base.

export const NOMBRE_FORMATO = "VETRIA-CONVENIO";
export const VERSION_FORMATO = 1;

export const LIMITES_EXCEL = { filasPorHoja: 5000, columnas: 60 };

export const TIPOS_VALOR_NUMERICO = ["IMPORTE", "PORCENTAJE", "CANTIDAD", "BOOLEANO"] as const;
export const TIPOS_VALOR_LEGAL = [...TIPOS_VALOR_NUMERICO, "TEXTO"] as const;
export const TIPOS_REMUNERACION = ["MENSUAL", "JORNAL", "HORA"] as const;
export const TIPOS_CONCEPTO = ["REMUNERATIVO", "NO_REMUNERATIVO", "DESCUENTO", "APORTE", "CONTRIBUCION", "INFORMATIVO"] as const;
export const MODOS_REDONDEO = ["MATEMATICO", "NINGUNO", "BANCARIO", "ARRIBA", "ABAJO"] as const;

export type TipoValorNumerico = (typeof TIPOS_VALOR_NUMERICO)[number];
export type TipoValorLegal = (typeof TIPOS_VALOR_LEGAL)[number];
export type TipoRemuneracion = (typeof TIPOS_REMUNERACION)[number];
export type TipoConcepto = (typeof TIPOS_CONCEPTO)[number];
export type ModoRedondeo = (typeof MODOS_REDONDEO)[number];

export type TipoColumna = "texto" | "codigo" | "fecha" | "decimal" | "entero" | "sino" | "lista";

export interface Columna {
  /** Encabezado de la fila 1, tal cual se escribe. */
  nombre: string;
  obligatoria?: boolean;
  tipo: TipoColumna;
  lista?: readonly string[];
  /** Ayuda que se muestra como nota de la celda del encabezado. */
  ayuda: string;
  ancho?: number;
}

export interface Hoja {
  nombre: string;
  /** Mínimo y máximo de filas de datos (para Sindicato y Convenio). */
  maxFilas?: number;
  columnas: Columna[];
}

const c = (nombre: string, tipo: TipoColumna, ayuda: string, extra: Partial<Columna> = {}): Columna => ({ nombre, tipo, ayuda, ...extra });

export const HOJA_LEAME = "Léame";

export const HOJAS = {
  sindicato: {
    nombre: "Sindicato",
    maxFilas: 1,
    columnas: [
      c("codigo", "codigo", "Código único del sindicato. Ej.: FAECYS", { obligatoria: true, ancho: 14 }),
      c("nombre", "texto", "Nombre completo del sindicato", { obligatoria: true, ancho: 50 }),
      c("sigla", "texto", "Sigla. Ej.: FAECyS", { ancho: 14 }),
      c("cuit", "codigo", "11 dígitos, sin guiones", { ancho: 14 }),
    ],
  },
  convenio: {
    nombre: "Convenio",
    maxFilas: 1,
    columnas: [
      c("codigo", "codigo", "Código único del convenio. Ej.: 130-75", { obligatoria: true, ancho: 14 }),
      c("nombre", "texto", "Nombre del convenio", { obligatoria: true, ancho: 48 }),
      c("rubro", "texto", "Rubro. Ej.: Comercio", { ancho: 18 }),
      c("sindicato", "codigo", "Código del sindicato (de la hoja Sindicato o ya cargado). Vacío = sin sindicato", { ancho: 14 }),
      c("activo", "sino", "SI o NO. Por omisión SI", { ancho: 10 }),
    ],
  },
  categorias: {
    nombre: "Categorias",
    columnas: [
      c("codigo", "codigo", "Código único dentro del convenio. Ej.: ADM-A", { obligatoria: true, ancho: 14 }),
      c("nombre", "texto", "Nombre de la categoría. Ej.: Categoría A", { obligatoria: true, ancho: 34 }),
      c("rama", "texto", "Rama o agrupación (Maestranza, Administrativo…). Se guarda como «rama · nombre»", { ancho: 26 }),
      c("orden", "entero", "Entero >= 0: orden de listado", { ancho: 9 }),
      c("activa", "sino", "SI o NO. Por omisión SI", { ancho: 9 }),
    ],
  },
  escalas: {
    nombre: "Escalas",
    columnas: [
      c("categoria", "codigo", "Código de una categoría de la hoja Categorias", { obligatoria: true, ancho: 14 }),
      c("vigente_desde", "fecha", "AAAA-MM-DD", { obligatoria: true, ancho: 14 }),
      c("vigente_hasta", "fecha", "AAAA-MM-DD o vacío (sin fin)", { ancho: 14 }),
      c("basico", "decimal", "Básico (escala.basico), hasta 2 decimales", { obligatoria: true, ancho: 16 }),
      c("tipo_valor", "lista", "MENSUAL (por omisión), JORNAL u HORA", { lista: TIPOS_REMUNERACION, ancho: 13 }),
      c("fuente", "texto", "Acuerdo o documento de origen de la escala", { ancho: 60 }),
    ],
  },
  escalasAdicionales: {
    nombre: "Escalas adicionales",
    columnas: [
      c("categoria", "codigo", "Código de la categoría", { obligatoria: true, ancho: 14 }),
      c("vigente_desde", "fecha", "Inicio del tramo de la hoja Escalas al que pertenece", { obligatoria: true, ancho: 14 }),
      c("clave", "codigo", "Clave: se usa como escala.<clave> en las fórmulas. 'basico' está reservada", { obligatoria: true, ancho: 22 }),
      c("descripcion", "texto", "Descripción del adicional", { ancho: 36 }),
      c("tipo_valor", "lista", "IMPORTE, PORCENTAJE (fracción), CANTIDAD o BOOLEANO", { obligatoria: true, lista: TIPOS_VALOR_NUMERICO, ancho: 14 }),
      c("valor", "texto", "Número con punto decimal (hasta 6 decimales). BOOLEANO: 1/0 o SI/NO", { obligatoria: true, ancho: 16 }),
    ],
  },
  conceptos: {
    nombre: "Conceptos",
    columnas: [
      c("codigo", "codigo", "Empieza con un número; letras, números o _ (máx. 20). Ej.: 1001", { obligatoria: true, ancho: 10 }),
      c("nombre", "texto", "Nombre del concepto (lo que imprime el recibo)", { obligatoria: true, ancho: 38 }),
      c("activo", "sino", "SI o NO. NO lo saca de las liquidaciones nuevas. Por omisión SI", { ancho: 9 }),
      c("vigente_desde", "fecha", "Inicio de esta versión", { obligatoria: true, ancho: 14 }),
      c("vigente_hasta", "fecha", "Fin de esta versión o vacío", { ancho: 14 }),
      c("tipo", "lista", "Tipo de concepto", { obligatoria: true, lista: TIPOS_CONCEPTO, ancho: 18 }),
      c("formula", "texto", "Fórmula (ver motor.md). No empieza con =", { obligatoria: true, ancho: 60 }),
      c("cantidad", "texto", "Fórmula de cantidad (opcional)", { ancho: 24 }),
      c("condicion", "texto", "Condición booleana (opcional). Ej.: ausencias_injustificadas == 0", { ancho: 34 }),
      c("orden", "entero", "Orden de cálculo y de recibo (entero >= 0)", { ancho: 9 }),
      c("imprime_recibo", "sino", "SI o NO. Por omisión SI (NO para CONTRIBUCION)", { ancho: 14 }),
      c("redondeo", "lista", "MATEMATICO (por omisión), NINGUNO, BANCARIO, ARRIBA, ABAJO", { lista: MODOS_REDONDEO, ancho: 14 }),
      c("decimales", "entero", "0 a 6. Por omisión 2", { ancho: 10 }),
      c("bases", "texto", "Bases con que se grava, separadas por ; (JUBILACION;INSSJP;…). Un - adelante resta", { ancho: 44 }),
      c("observaciones", "texto", "Texto libre", { ancho: 60 }),
    ],
  },
  aplicacion: {
    nombre: "Aplicacion",
    columnas: [
      c("concepto", "codigo", "Código del concepto (de Conceptos o de sistema)", { obligatoria: true, ancho: 12 }),
      c("vigente_desde", "fecha", "Inicio del tramo", { obligatoria: true, ancho: 14 }),
      c("vigente_hasta", "fecha", "Fin del tramo o vacío", { ancho: 14 }),
    ],
  },
  parametrosConcepto: {
    nombre: "Parametros concepto",
    columnas: [
      c("concepto", "codigo", "Código del concepto", { obligatoria: true, ancho: 12 }),
      c("aplica_desde", "fecha", "vigente_desde del tramo de Aplicacion (vacío si el concepto tiene un solo tramo)", { ancho: 14 }),
      c("clave", "codigo", "Se usa como param.<clave> en la fórmula", { obligatoria: true, ancho: 26 }),
      c("tipo", "lista", "IMPORTE, PORCENTAJE (fracción), CANTIDAD o BOOLEANO", { obligatoria: true, lista: TIPOS_VALOR_NUMERICO, ancho: 14 }),
      c("valor", "texto", "Número con punto decimal (hasta 6 decimales). BOOLEANO: 1/0 o SI/NO", { obligatoria: true, ancho: 16 }),
    ],
  },
  parametrosLegales: {
    nombre: "Parametros legales",
    columnas: [
      c("clave", "codigo", "Se usa como legal.<clave>. Ej.: indemnizacion.art245.general.tope", { obligatoria: true, ancho: 50 }),
      c("vigente_desde", "fecha", "Inicio de vigencia", { obligatoria: true, ancho: 14 }),
      c("vigente_hasta", "fecha", "Fin de vigencia o vacío", { ancho: 14 }),
      c("tipo", "lista", "IMPORTE, PORCENTAJE (fracción), CANTIDAD, BOOLEANO o TEXTO", { obligatoria: true, lista: TIPOS_VALOR_LEGAL, ancho: 14 }),
      c("valor", "texto", "Número con punto decimal, o texto si tipo = TEXTO", { obligatoria: true, ancho: 20 }),
      c("descripcion", "texto", "Descripción", { ancho: 60 }),
      c("fuente", "texto", "Norma o documento de origen", { ancho: 60 }),
    ],
  },
} satisfies Record<string, Hoja>;

export type ClaveHoja = keyof typeof HOJAS;
export const ORDEN_HOJAS: ClaveHoja[] = ["sindicato", "convenio", "categorias", "escalas", "escalasAdicionales", "conceptos", "aplicacion", "parametrosConcepto", "parametrosLegales"];

// ---------------------------------------------------------------------------
// Modelo canónico del convenio (lo que la planilla expresa y lo que se compara con el catálogo)
// ---------------------------------------------------------------------------

export interface Origen {
  hoja: string;
  fila: number;
}

/** Fechas "AAAA-MM-DD"; decimales como texto canónico (sin ceros de sobra). */
export interface ModeloSindicato { codigo: string; nombre: string; sigla: string | null; cuit: string | null; origen?: Origen }
export interface ModeloConvenioDatos { codigo: string; nombre: string; rubro: string | null; sindicato: string | null; activo: boolean; origen?: Origen }
export interface ModeloCategoria { codigo: string; nombre: string; orden: number; activa: boolean; origen?: Origen }
export interface ModeloValorEscala { clave: string; descripcion: string | null; tipo: TipoValorNumerico; valor: string; origen?: Origen }
export interface ModeloEscala {
  categoria: string;
  desde: string;
  hasta: string | null;
  basico: string;
  tipoValor: TipoRemuneracion;
  fuente: string | null;
  valores: ModeloValorEscala[];
  origen?: Origen;
}
export interface ModeloBase { base: string; signo: 1 | -1 }
export interface ModeloVersion {
  desde: string;
  hasta: string | null;
  tipo: TipoConcepto;
  formula: string;
  cantidad: string | null;
  condicion: string | null;
  orden: number;
  imprime: boolean;
  redondeo: ModoRedondeo;
  decimales: number;
  bases: ModeloBase[];
  observaciones: string | null;
  origen?: Origen;
}
export interface ModeloConcepto { codigo: string; nombre: string; activo: boolean; versiones: ModeloVersion[]; origen?: Origen }
export interface ModeloParametro { clave: string; tipo: TipoValorNumerico; valor: string; origen?: Origen }
export interface ModeloAplicacion { concepto: string; desde: string; hasta: string | null; parametros: ModeloParametro[]; origen?: Origen }
export interface ModeloParametroLegal {
  clave: string;
  tipo: TipoValorLegal;
  /** Número canónico o texto (tipo TEXTO). */
  valor: string;
  descripcion: string | null;
  fuente: string | null;
  desde: string;
  hasta: string | null;
  origen?: Origen;
}

export interface ModeloConvenio {
  sindicato: ModeloSindicato | null;
  convenio: ModeloConvenioDatos;
  categorias: ModeloCategoria[];
  escalas: ModeloEscala[];
  conceptos: ModeloConcepto[];
  aplicaciones: ModeloAplicacion[];
  parametrosLegales: ModeloParametroLegal[];
}

// ---------------------------------------------------------------------------
// Errores y advertencias de la planilla
// ---------------------------------------------------------------------------

export type CodigoError =
  | "FORMATO_INVALIDO" | "VERSION_NO_SOPORTADA" | "HOJA_FALTANTE" | "COLUMNA_FALTANTE" | "COLUMNA_DESCONOCIDA"
  | "CELDA_CON_FORMULA_EXCEL" | "CELDA_CON_ERROR" | "CAMPO_OBLIGATORIO" | "VALOR_INVALIDO" | "LISTA_INVALIDA"
  | "DUPLICADO" | "VIGENCIA_INVERTIDA" | "VIGENCIA_SOLAPADA" | "REFERENCIA_INEXISTENTE" | "FORMULA_INVALIDA"
  | "BASE_INEXISTENTE" | "CODIGO_DE_SISTEMA" | "LIMITE_EXCEDIDO";

export interface Problema {
  hoja: string;
  fila: number | null;
  columna: string | null;
  codigo: string;
  mensaje: string;
}

// Utilidades de normalización compartidas
export const sinAcentos = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
export const normalizarNombre = (t: string) => sinAcentos(t).toLowerCase().replace(/[\s_]+/g, "_").trim();
export const SEP_RAMA = " · ";
export const nombreCompletoCategoria = (rama: string | null, nombre: string) => (rama ? `${rama}${SEP_RAMA}${nombre}` : nombre);
export function separarRama(nombreCompleto: string): { rama: string | null; nombre: string } {
  const i = nombreCompleto.indexOf(SEP_RAMA);
  return i > 0 ? { rama: nombreCompleto.slice(0, i), nombre: nombreCompleto.slice(i + SEP_RAMA.length) } : { rama: null, nombre: nombreCompleto };
}
