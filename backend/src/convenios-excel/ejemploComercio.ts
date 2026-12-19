import type { ModeloAplicacion, ModeloConcepto, ModeloConvenio, ModeloParametro, ModeloParametroLegal } from "./formato";
import { CONCEPTOS_COMERCIO, TOPES_245 } from "../plantillas/comercioConvenio";
import { CONCEPTOS_SISTEMA, PARAMETROS_LEGALES } from "../plantillas/comercioLegal";
import type { DefConcepto } from "../plantillas/tipos";

// Ejemplo del formato: el convenio de Empleados de Comercio (CCT 130/75). Los CONCEPTOS (fórmulas, bases, parámetros),
// los parámetros legales y los topes del Art. 245 NO se copian: se generan desde las mismas definiciones que usan los
// scripts de carga (scripts/cargar-convenio-comercio.ts y cargar-sistema-legal.ts, fuente de verdad de T2), así importar esta
// planilla sobre un catálogo cargado con esos scripts da todo IGUAL. Un test lo comprueba.
// Lo que los scripts no exportan (sindicato, convenio, categorías y básicos de la escala) está acá y hay que mantenerlo
// igual a cargar-convenio-comercio.ts. Es un EJEMPLO del formato, no la fuente de verdad del catálogo.
//
// Se importa solo cuando se pide (dynamic import en el servicio). Las definiciones viven en src/plantillas/: src nunca importa de scripts/ (el Dockerfile solo copia src).

const DESDE = "2026-12-01";
const FUENTE =
  "CCT 130/75 Empleados de Comercio, escala diciembre 2026, acuerdo FAECyS y CAC de octubre 2026 (jornada completa de 48 hs semanales); " +
  "cargada por Vetria según la planilla de la escala vigente (fuente de consulta: ignacioonline.com.ar).";
const FUENTE_LEGAL_TOPES = FUENTE;

// [código de rama, nombre de rama, [letra, básico][]]
const RAMAS: [string, string, [string, number][]][] = [
  ["MAE", "Maestranza", [["A", 1278222], ["B", 1281807], ["C", 1294369]]],
  ["ADM", "Administrativo", [["A", 1291680], ["B", 1297068], ["C", 1302449], ["D", 1318603], ["E", 1332061], ["F", 1351804]]],
  ["CAJ", "Cajeros", [["A", 1296165], ["B", 1302449], ["C", 1310526]]],
  ["AUX", "Personal Auxiliar", [["A", 1296165], ["B", 1305139], ["C", 1334754]]],
  ["AES", "Auxiliar Especializado", [["A", 1306938], ["B", 1323088]]],
  ["VEN", "Vendedores", [["A", 1296165], ["B", 1323091], ["C", 1332061], ["D", 1351804]]],
];

const parametros = (d: DefConcepto): ModeloParametro[] => d.parametros.map((p) => ({ clave: p.clave, tipo: p.tipoValor, valor: p.valorNumerico }));

/** Códigos de los conceptos de sistema que este ejemplo aplica al convenio (tienen que existir en el catálogo). */
export const CODIGOS_SISTEMA_EJEMPLO = CONCEPTOS_SISTEMA.map((c) => c.codigo);

export function modeloEjemploComercio(): ModeloConvenio {
  const categorias: ModeloConvenio["categorias"] = [];
  const escalas: ModeloConvenio["escalas"] = [];
  let orden = 0;
  for (const [pref, rama, cats] of RAMAS) {
    for (const [letra, basico] of cats) {
      orden += 10;
      const codigo = `${pref}-${letra}`;
      categorias.push({ codigo, nombre: `${rama} · Categoría ${letra}`, orden, activa: true });
      escalas.push({ categoria: codigo, desde: DESDE, hasta: null, basico: String(basico), tipoValor: "MENSUAL", fuente: FUENTE, valores: [] });
    }
  }
  const conceptos: ModeloConcepto[] = CONCEPTOS_COMERCIO.map((d) => ({
    codigo: d.codigo, nombre: d.nombre, activo: d.activo,
    versiones: [{
      desde: DESDE, hasta: null, tipo: d.tipo, formula: d.formula, cantidad: d.formulaCantidad ?? null, condicion: d.condicion ?? null, orden: d.orden,
      imprime: d.imprime ?? d.tipo !== "CONTRIBUCION", redondeo: "MATEMATICO", decimales: 2, bases: d.bases.map((base) => ({ base, signo: 1 as const })), observaciones: d.observaciones || null,
    }],
  }));
  // Los conceptos de sistema no se definen en la planilla: solo se aplican al convenio (con sus parámetros).
  const aplicaciones: ModeloAplicacion[] = [...CONCEPTOS_COMERCIO, ...CONCEPTOS_SISTEMA].map((d) => ({ concepto: d.codigo, desde: DESDE, hasta: null, parametros: parametros(d) }));
  const legales: ModeloParametroLegal[] = [
    ...PARAMETROS_LEGALES.map((p) => ({ clave: p.clave, tipo: p.tipoValor, valor: p.valor, descripcion: p.descripcion, fuente: p.fuente, desde: DESDE, hasta: null })),
    ...TOPES_245.map(([clave, descripcion, valor]) => ({ clave, tipo: "IMPORTE" as const, valor, descripcion, fuente: FUENTE_LEGAL_TOPES, desde: DESDE, hasta: null })),
  ];
  return {
    sindicato: { codigo: "FAECYS", nombre: "Federación Argentina de Empleados de Comercio y Servicios", sigla: "FAECyS", cuit: null },
    convenio: { codigo: "130-75", nombre: "Empleados de Comercio (CCT 130/75)", rubro: "Comercio", sindicato: "FAECYS", activo: true },
    categorias,
    escalas,
    conceptos,
    aplicaciones,
    parametrosLegales: legales,
  };
}
