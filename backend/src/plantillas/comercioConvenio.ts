// Plantilla del convenio de Empleados de Comercio (CCT 130/75): sindicato, convenio, categorías, escala de diciembre 2026,
// conceptos con sus fórmulas, adicionales y topes del Art. 245 LCT. Es la FUENTE DE VERDAD de esos datos: la usan
// scripts/cargar-convenio-comercio.ts (carga manual con --aplicar) y la acción «cargar plantilla» de la puesta en marcha
// (services/plantillaCatalogo.service.ts). Vive en src/ para que el servidor la tenga en la imagen de producción.
//
// FUENTE DE LOS VALORES: ignacioonline.com.ar (sitio de terceros, NO oficial), acuerdo FAECyS y CAC
// de octubre 2026. Verificar contra la escala oficial publicada antes de liquidar con ella.

import type { Param, DefConcepto } from "./tipos";

export const FUENTE =
  "CCT 130/75 Empleados de Comercio, escala diciembre 2026, acuerdo FAECyS y CAC de octubre 2026 (jornada completa de 48 hs semanales); " +
  "cargada por Vetria según la planilla de la escala vigente (fuente de consulta: ignacioonline.com.ar).";

// ---------------------------------------------------------------------------
// Datos informados por el dueño
// ---------------------------------------------------------------------------

export const SINDICATO = { nmsindicato: "Federación Argentina de Empleados de Comercio y Servicios", codigo: "FAECYS", sigla: "FAECyS" }; // código a confirmar
export const CODIGOS_CONVENIO = ["130-75", "CCT-130-75"]; // si ya existe uno, se reutiliza y se conserva su código
export const CONVENIO = { codigo: "130-75", nmconvenio: "Empleados de Comercio (CCT 130/75)", rubro: "Comercio" };
const NR_INCREMENTO = 80000;
const NR_RECOMPOSICION = 20000;

// [código de rama, nombre de rama, [letra, básico, total bruto informado][]]
export const RAMAS: [string, string, [string, number, number][]][] = [
  ["MAE", "Maestranza", [["A", 1278222, 1378222], ["B", 1281807, 1381807], ["C", 1294369, 1394369]]],
  ["ADM", "Administrativo", [["A", 1291680, 1391680], ["B", 1297068, 1397068], ["C", 1302449, 1402449], ["D", 1318603, 1418603], ["E", 1332061, 1432061], ["F", 1351804, 1451804]]],
  ["CAJ", "Cajeros", [["A", 1296165, 1396165], ["B", 1302449, 1402449], ["C", 1310526, 1410526]]],
  ["AUX", "Personal Auxiliar", [["A", 1296165, 1396165], ["B", 1305139, 1405139], ["C", 1334754, 1434754]]],
  ["AES", "Auxiliar Especializado", [["A", 1306938, 1406938], ["B", 1323088, 1423088]]],
  ["VEN", "Vendedores", [["A", 1296165, 1396165], ["B", 1323091, 1423091], ["C", 1332061, 1432061], ["D", 1351804, 1451804]]],
];

// Control de transcripción: básico + las dos sumas NR tiene que dar el total bruto informado.
for (const [, rama, cats] of RAMAS) for (const [letra, basico, total] of cats) {
  if (basico + NR_INCREMENTO + NR_RECOMPOSICION !== total) throw new Error(`Datos inconsistentes: ${rama} ${letra}: ${basico} + NR no da ${total}`);
}

const BASES_REMUNERATIVAS = ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"];
// Las sumas no remunerativas integran SOLO estas bases (recibo de referencia): no jubilación ni INSSJP.
const BASES_NR = ["OBRA_SOCIAL", "SINDICAL", "ART"];
const jornadaParam: Param = { clave: "jornada_completa_hs", tipoValor: "CANTIDAD", valorNumerico: "48" };
const diasBaseParam: Param = { clave: "dias_base", tipoValor: "CANTIDAD", valorNumerico: "30" }; // el mes de Comercio vale 30 días
// Proporción de jornada (Art. 92 ter LCT) y de días liquidados (base 30, motor.md 7.1), multiplicando ANTES de dividir.
const PRORRATEO = "dias_liquidados * minimo(horas_semanales, param.jornada_completa_hs) / (param.dias_base * param.jornada_completa_hs)";
// Presentismo Art. 40 = 1/12: el divisor es un parámetro entero para que la fracción sea exacta.
const presentismoParam: Param = { clave: "divisor_presentismo", tipoValor: "CANTIDAD", valorNumerico: "12" };
const antiguedadParam: Param = { clave: "porcentaje_antiguedad", tipoValor: "PORCENTAJE", valorNumerico: "0.01" };
const SIN_AUSENCIAS = "ausencias_injustificadas == 0";
const OBS_RECIBO = "Verificado contra el recibo de referencia (Administrativo A, 10 años, diciembre 2026).";
const SEPARADO = "Línea separada como en el recibo; integra solo OBRA_SOCIAL, SINDICAL y ART (no jubilación ni INSSJP).";

export const CONCEPTOS_COMERCIO: DefConcepto[] = [
  {
    codigo: "1001", nombre: "Sueldo básico", tipo: "REMUNERATIVO", orden: 10, bases: BASES_REMUNERATIVAS, activo: true,
    formula: `basico_escala * ${PRORRATEO}`,
    parametros: [jornadaParam, diasBaseParam],
    observaciones: "Básico de la escala por categoría para jornada completa de 48 hs; jornada parcial proporcional a las horas pactadas sobre 48 (Art. 92 ter LCT) y mes parcial por días liquidados sobre 30 (dias_liquidados). Requiere horas semanales en la condición del legajo.",
  },
  {
    codigo: "1010", nombre: "Antigüedad", tipo: "REMUNERATIVO", orden: 20, bases: BASES_REMUNERATIVAS, activo: true,
    formula: "c1001 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [antiguedadParam],
    observaciones: "1% por año de antigüedad sobre el básico.",
  },
  {
    codigo: "1020", nombre: "Asistencia y puntualidad (Art. 40)", tipo: "REMUNERATIVO", orden: 30, bases: BASES_REMUNERATIVAS, activo: true,
    formula: "(c1001 + c1010) / param.divisor_presentismo",
    condicion: SIN_AUSENCIAS,
    parametros: [presentismoParam],
    observaciones: `Art. 40 del CCT 130/75: 1/12 (8,33 %) sobre básico + antigüedad, solo sin ausencias injustificadas. ${OBS_RECIBO} La condición de ausencias queda a confirmar con el contador.`,
  },
  // Sumas no remunerativas del acuerdo de abril 2026: cada una con su antigüedad y su presentismo, en el orden del recibo.
  {
    codigo: "1003", nombre: "Recomposición Acuerdo Abril 2026", tipo: "NO_REMUNERATIVO", orden: 51, bases: BASES_NR, activo: true,
    formula: `param.monto * ${PRORRATEO}`,
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: String(NR_RECOMPOSICION) }, jornadaParam, diasBaseParam],
    observaciones: `Suma no remunerativa del acuerdo, igual para todas las categorías, proporcional a la jornada y a los días liquidados (base 30). ${SEPARADO}`,
  },
  {
    codigo: "1011", nombre: "Antigüedad s/ Recomposición", tipo: "NO_REMUNERATIVO", orden: 52, bases: BASES_NR, activo: true,
    formula: "c1003 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [antiguedadParam],
    observaciones: `1% por año de antigüedad sobre la Recomposición. ${SEPARADO}`,
  },
  {
    codigo: "1021", nombre: "Presentismo s/ Recomposición", tipo: "NO_REMUNERATIVO", orden: 53, bases: BASES_NR, activo: true,
    formula: "(c1003 + c1011) / param.divisor_presentismo",
    condicion: SIN_AUSENCIAS,
    parametros: [presentismoParam],
    observaciones: `1/12 sobre la Recomposición más su antigüedad (Art. 40). ${SEPARADO}`,
  },
  {
    codigo: "1002", nombre: "Incremento Acuerdo Abril 2026", tipo: "NO_REMUNERATIVO", orden: 54, bases: BASES_NR, activo: true,
    formula: `param.monto * ${PRORRATEO}`,
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: String(NR_INCREMENTO) }, jornadaParam, diasBaseParam],
    observaciones: `Suma no remunerativa del acuerdo, igual para todas las categorías, proporcional a la jornada y a los días liquidados (base 30). ${SEPARADO}`,
  },
  {
    codigo: "1012", nombre: "Antigüedad s/ Incremento", tipo: "NO_REMUNERATIVO", orden: 55, bases: BASES_NR, activo: true,
    formula: "c1002 * param.porcentaje_antiguedad * anios_antiguedad",
    parametros: [antiguedadParam],
    observaciones: `1% por año de antigüedad sobre el Incremento. ${SEPARADO}`,
  },
  {
    codigo: "1022", nombre: "Presentismo s/ Incremento", tipo: "NO_REMUNERATIVO", orden: 56, bases: BASES_NR, activo: true,
    formula: "(c1002 + c1012) / param.divisor_presentismo",
    condicion: SIN_AUSENCIAS,
    parametros: [presentismoParam],
    observaciones: `1/12 sobre el Incremento más su antigüedad (Art. 40). ${SEPARADO}`,
  },
  // Aportes del trabajador de sindicato / obra social del convenio. Base: bruto con sumas no remunerativas.
  aporte("2010", "Obra social OSECAC", "base.OBRA_SOCIAL * param.alicuota", "0.03", 600, "OBRA_SOCIAL", "3 % sobre el bruto (remunerativo + no remunerativo, base OBRA_SOCIAL)."),
  aporte("2020", "Aporte solidario Art. 100", "base.SINDICAL * param.alicuota", "0.02", 610, "SINDICAL", "2 % sobre el bruto (base SINDICAL). Aporte solidario del Art. 100 del CCT."),
  aporte("2021", "FAECyS Art. 100", "base.SINDICAL * param.alicuota", "0.005", 611, "SINDICAL", "0,5 % sobre el bruto (base SINDICAL). FAECyS, Art. 100 del CCT."),
  // Contribuciones del empleador que fija el CCT (no se imprimen en el recibo del trabajador).
  contribucion("3010", "INACAP", "param.monto", [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "6391.11" }], 910, "OTROS_CCT", "Fija del convenio: 6.391,11 por mes. A confirmar si depende de la categoría o la jornada."),
  contribucion("3011", "Contribución OSECAC", "param.monto", [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "28000" }], 911, "OBRA_SOCIAL", "Fija del convenio: 28.000 por mes. A confirmar si depende de la categoría o la jornada."),
  contribucion("3012", "Seguro de Retiro La Estrella", "base.JUBILACION * param.alicuota", [{ clave: "alicuota", tipoValor: "PORCENTAJE", valorNumerico: "0.016" }], 912, "OTROS_CCT", "1,6 % sobre el remunerativo (base JUBILACION). A confirmar si lo paga toda empresa o solo las adheridas (si es opcional, desactivar por empresa)."),
  contribucion("3013", "Seguro de Vida CCT 130/75", "param.monto", [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "7203.81" }], 913, "OTROS_CCT", "Fija del convenio: 7.203,81 por mes. A confirmar si depende de la categoría o la jornada."),
  // Adicionales de convenio: quedan INACTIVOS hasta definir cómo se dispara cada uno por legajo (no hay novedad ni
  // marca que lo indique); con el parámetro y la vigencia ya cargados, activarlos es un cambio mínimo.
  adicionalFijo("1100", "Armado de vidrieras (Art. 23)", "50674.40", 40),
  adicionalFijo("1110", "Cajero A y C (Art. 30)", "158780.24", 41),
  adicionalFijo("1111", "Cajero B (Art. 30)", "625175.70", 42),
  adicionalKm("1120", "Ayudante chofer hasta 100 km (Art. 36)", "106.29", 43),
  adicionalKm("1121", "Ayudante chofer más de 100 km (Art. 36)", "130.69", 44),
  adicionalKm("1130", "Chofer hasta 100 km", "130.51", 45),
  adicionalKm("1131", "Chofer más de 100 km", "152.16", 46),
];

function aporte(codigo: string, nombre: string, formula: string, alicuota: string, orden: number, costo: string, observaciones: string): DefConcepto {
  return {
    codigo, nombre, tipo: "APORTE", orden, bases: [], activo: true, formula,
    parametros: [{ clave: "alicuota", tipoValor: "PORCENTAJE", valorNumerico: alicuota }],
    observaciones: `${observaciones} ${OBS_RECIBO} Alícuota como parámetro del convenio (sobrescribible por empresa). costo:${costo}`,
  };
}
function contribucion(codigo: string, nombre: string, formula: string, parametros: Param[], orden: number, costo: string, observaciones: string): DefConcepto {
  return {
    codigo, nombre, tipo: "CONTRIBUCION", orden, bases: [], activo: true, formula, parametros,
    observaciones: `Contribución del empleador por el CCT 130/75 (no se imprime en el recibo). ${observaciones} ${OBS_RECIBO} Importes pendientes de validar por el contador. costo:${costo}`,
  };
}

function adicionalFijo(codigo: string, nombre: string, monto: string, orden: number): DefConcepto {
  return {
    codigo, nombre, tipo: "REMUNERATIVO", orden, bases: BASES_REMUNERATIVAS, activo: false,
    formula: "param.monto",
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: monto }],
    observaciones: "INACTIVO: falta definir cómo se asigna a cada legajo. Monto de la escala de diciembre 2026; naturaleza y bases a confirmar.",
  };
}
function adicionalKm(codigo: string, nombre: string, valorKm: string, orden: number): DefConcepto {
  return {
    codigo, nombre, tipo: "REMUNERATIVO", orden, bases: BASES_REMUNERATIVAS, activo: false,
    formula: "param.valor_km * cantidad",
    formulaCantidad: "0",
    parametros: [{ clave: "valor_km", tipoValor: "IMPORTE", valorNumerico: valorKm }],
    observaciones: "INACTIVO: valor por kilómetro de la escala de diciembre 2026. La cantidad (km recorridos) es un marcador en 0: falta una novedad de kilómetros. Naturaleza y bases a confirmar.",
  };
}

// Topes indemnizatorios del Art. 245 LCT: parámetros legales globales (importe, con fuente y vigencia).
export const TOPES_245: [string, string, string][] = [
  ["indemnizacion.art245.general.promedio", "Art. 245 LCT, alcance general: promedio de remuneraciones", "1528346.44"],
  ["indemnizacion.art245.general.tope", "Art. 245 LCT, alcance general: tope", "4585039.33"],
  ["indemnizacion.art245.rionegro_neuquen.promedio", "Art. 245 LCT, Río Negro y Neuquén: promedio de remuneraciones", "1604763.77"],
  ["indemnizacion.art245.rionegro_neuquen.tope", "Art. 245 LCT, Río Negro y Neuquén: tope", "4814291.30"],
  ["indemnizacion.art245.patagonia_sur.promedio", "Art. 245 LCT, Chubut, Santa Cruz y Tierra del Fuego: promedio de remuneraciones", "1834015.73"],
  ["indemnizacion.art245.patagonia_sur.tope", "Art. 245 LCT, Chubut, Santa Cruz y Tierra del Fuego: tope", "5502047.20"],
];
