// Plantilla de los conceptos SISTEMA de ley (aportes del trabajador y contribuciones del empleador) y de sus parámetros
// legales PROVISORIOS, para poder liquidar Comercio (CCT 130/75). Fuente de verdad compartida por
// scripts/cargar-sistema-legal.ts y la acción «cargar plantilla» de la puesta en marcha.
//
// FUENTE DE LOS VALORES: recibo de referencia de la calculadora «Empleados de Comercio - Ignacio online»
// (sitio de terceros, no oficial). TODOS los valores están PENDIENTES de validar por el contador.

import type { Param, DefConcepto, DefParametroLegal } from "./tipos";

const FUENTE =
  "Recibo de referencia de la calculadora «Empleados de Comercio - Ignacio online» (diciembre 2026, sitio de terceros, no oficial). " +
  "PENDIENTE de validar por el contador contra la norma vigente.";
const OBS = "Valor tomado del recibo de referencia de Ignacio Online; PENDIENTE de validar por el contador.";

// ---- Parámetros legales provisorios (vigencia desde 2026-12-01, sin fin) ----
export const PARAMETROS_LEGALES: DefParametroLegal[] = [
  { clave: "jubilacion.aporte_trabajador", descripcion: "Aporte jubilatorio del trabajador (SIPA)", tipoValor: "PORCENTAJE", valor: "0.11", fuente: FUENTE },
  { clave: "ley19032.aporte_trabajador", descripcion: "Aporte del trabajador a la Ley 19.032 (INSSJP)", tipoValor: "PORCENTAJE", valor: "0.03", fuente: FUENTE },
  { clave: "sipa.contribucion_empleador", descripcion: "Contribución patronal SIPA (incluye INSSJP y asignaciones). Depende del tipo de empleador y de la reforma vigente", tipoValor: "PORCENTAJE", valor: "0.155", fuente: FUENTE },
  { clave: "fal.contribucion_empleador", descripcion: "Contribución patronal al Fondo de Asistencia Laboral (FAL, Dto. 407/2026)", tipoValor: "PORCENTAJE", valor: "0.025", fuente: FUENTE },
  { clave: "obra_social.contribucion_empleador", descripcion: "Contribución patronal a la obra social", tipoValor: "PORCENTAJE", valor: "0.06", fuente: FUENTE },
  { clave: "detraccion_sipa", descripcion: "Detracción de la base de las contribuciones patronales SIPA y FAL (Ley 27.541). Confirmar vigencia y actualización", tipoValor: "IMPORTE", valor: "7003.68", fuente: FUENTE },
];

// Conceptos SISTEMA (códigos 6xxx, que no chocan con los 1xxx-3xxx del convenio ni con los de demo 5xxx / 9010).
const detraccion = "maximo(base.JUBILACION - legal.detraccion_sipa, 0)";
export const CONCEPTOS_SISTEMA: DefConcepto[] = [
  {
    codigo: "6010", nombre: "Jubilación", tipo: "APORTE", orden: 700, bases: [], activo: true,
    formula: "base.JUBILACION * legal.jubilacion.aporte_trabajador", parametros: [],
    observaciones: `Aporte jubilatorio 11 % sobre el remunerativo (base JUBILACION). ${OBS}` + " costo:SIPA",
  },
  {
    codigo: "6020", nombre: "Ley 19.032 (INSSJP)", tipo: "APORTE", orden: 710, bases: [], activo: true,
    formula: "base.INSSJP * legal.ley19032.aporte_trabajador", parametros: [],
    observaciones: `Aporte del 3 % a la Ley 19.032 sobre el remunerativo (base INSSJP). ${OBS}` + " costo:INSSJP",
  },
  {
    codigo: "6110", nombre: "Contribución SIPA", tipo: "CONTRIBUCION", orden: 920, bases: [], activo: true,
    formula: `${detraccion} * legal.sipa.contribucion_empleador`, parametros: [],
    observaciones: `15,5 % sobre (base JUBILACION − detracción del SIPA, mínimo 0). ${OBS} La alícuota depende del tipo de empleador (Pyme / no Pyme).` + " costo:SIPA",
  },
  {
    codigo: "6120", nombre: "Contribución FAL", tipo: "CONTRIBUCION", orden: 921, bases: [], activo: true,
    formula: `${detraccion} * legal.fal.contribucion_empleador`, parametros: [],
    observaciones: `2,5 % sobre la misma base que el SIPA (base JUBILACION − detracción). ${OBS}` + " costo:FAL",
  },
  {
    codigo: "6130", nombre: "Contribución obra social", tipo: "CONTRIBUCION", orden: 922, bases: [], activo: true,
    formula: "base.OBRA_SOCIAL * legal.obra_social.contribucion_empleador", parametros: [],
    observaciones: `6 % sobre el bruto, con sumas no remunerativas (base OBRA_SOCIAL). ${OBS}` + " costo:OBRA_SOCIAL",
  },
  {
    codigo: "6140", nombre: "ART + FFEP", tipo: "CONTRIBUCION", orden: 923, bases: [], activo: true,
    formula: "base.ART * param.alicuota + param.suma_fija",
    parametros: [
      { clave: "alicuota", tipoValor: "PORCENTAJE", valorNumerico: "0.03" },
      { clave: "suma_fija", tipoValor: "IMPORTE", valorNumerico: "2010" },
    ] satisfies Param[],
    observaciones:
      "PENDIENTE A CONFIRMAR: el recibo rotula «3 %» sobre el bruto (49.752,56) pero imprime 51.762,56 (3,1212 %); la diferencia, 2.010,00, se modela como suma fija. " +
      "La ART es un contrato de cada empresa: alícuota y suma fija son parámetros sobrescribibles por empresa. " + OBS + " costo:ART",
  },
  {
    codigo: "6150", nombre: "Seguro de Vida Obligatorio", tipo: "CONTRIBUCION", orden: 924, bases: [], activo: true,
    formula: "param.monto",
    parametros: [{ clave: "monto", tipoValor: "IMPORTE", valorNumerico: "424.62" }],
    observaciones: `Suma fija mensual del Seguro de Vida Obligatorio. ${OBS}` + " costo:SCVO",
  },
];
