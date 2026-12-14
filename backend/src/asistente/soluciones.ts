// De un error de la corrida (código + mensaje del legajo) a «por qué pasa» y «qué hacer». Determinista: los problemas
// frecuentes salen de docs/flujo-de-trabajo-liquidacion.md («Cuando algo no sale», generado en problemas.json) y los
// errores del motor se explican acá con lo que dice docs/motor.md. El modelo SOLO explica lo que esta tabla devuelve.
import { buscarProblema, CONOCIMIENTO, type Conocimiento } from "./conocimiento";
import type { ClavePantalla } from "./rutas";

export interface SolucionError {
  porQue: string;
  queHacer: string;
  /** Pantalla donde se arregla. `legajo` necesita el id del legajo; el resto no. */
  pantalla: ClavePantalla | null;
  /** true: lo corrige el equipo de Vetria (reglas del catálogo), no quien liquida. */
  loCorrigeVetria: boolean;
}

const CONFIGURACION: Record<string, string> = {
  FORMULA_SINTAXIS: "Una fórmula del catálogo está mal escrita.",
  VARIABLE_INEXISTENTE: "Una fórmula usa una variable, parámetro o concepto que no existe o que está desactivado.",
  CICLO_DEPENDENCIAS: "Dos o más conceptos se necesitan entre sí (un círculo) y el motor no puede decidir cuál calcula primero.",
  DIVISION_POR_CERO: "Una fórmula divide por cero con los datos de este legajo.",
  TIPO_INVALIDO: "Una fórmula o condición devuelve un tipo equivocado (la condición tiene que ser verdadero/falso; la fórmula, un número).",
  ENTRADA_DESCONOCIDA: "Una entrada del cálculo no está en la lista cerrada de variables del motor.",
  ENTRADA_INVALIDA: "Una entrada del cálculo tiene un valor que el motor no acepta.",
  REGLAS_INVALIDAS: "Las reglas armadas para este legajo no son coherentes.",
  REGLAS_AMBIGUAS: "Hay dos reglas vigentes a la vez para el mismo dato (por ejemplo dos escalas o dos parámetros que se superponen).",
};

export function solucionDeError(codigo: string, mensaje: string, k: Conocimiento = CONOCIMIENTO): SolucionError {
  const problema = buscarProblema(mensaje, k);
  if (codigo === "SIN_CONDICION" || codigo === "SIN_CONVENIO" || (codigo === "ENTRADA_FALTANTE" && problema)) {
    return {
      porQue: problema?.quePasa ?? "Al legajo le falta un dato de su condición laboral.",
      queHacer: problema?.queHacer ?? "Completar la condición laboral del legajo y volver a calcular.",
      pantalla: "legajo",
      loCorrigeVetria: false,
    };
  }
  if (codigo === "SIN_ESCALA") {
    return {
      porQue: problema?.quePasa ?? "La categoría del legajo no tiene escala salarial vigente en ese mes, ni hay una remuneración pactada en el legajo.",
      queHacer: problema?.queHacer ?? "Cargar la escala del mes en el convenio, o liquidar un mes que tenga escala, o pactar la remuneración en la condición del legajo.",
      pantalla: "convenios",
      loCorrigeVetria: true,
    };
  }
  if (codigo === "ENTRADA_FALTANTE") {
    return {
      porQue: "Una fórmula necesita un dato del legajo o del período que no se informó.",
      queHacer: "Revisar qué dato falta en el mensaje (antigüedad, días, horas semanales…), completarlo en el legajo o en las novedades y volver a calcular.",
      pantalla: "legajo",
      loCorrigeVetria: false,
    };
  }
  if (CONFIGURACION[codigo]) {
    return {
      porQue: CONFIGURACION[codigo],
      queHacer: "Es un problema de las reglas del catálogo, no de la persona: avisar al equipo de Vetria con el código del concepto que menciona el error para que lo corrija en Conceptos.",
      pantalla: "conceptos",
      loCorrigeVetria: true,
    };
  }
  return { porQue: "El cálculo de este legajo no pudo completarse.", queHacer: "Leer el mensaje del error y, si no alcanza, avisar al equipo de Vetria.", pantalla: null, loCorrigeVetria: false };
}
