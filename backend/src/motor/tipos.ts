// Tipos públicos del motor. Todo el dinero entra y sale como Decimal o como
// string decimal; nunca como number.
import type { Decimal, DecimalEntrada, ModoRedondeo } from "./decimal";

export type TipoConcepto = "REMUNERATIVO" | "NO_REMUNERATIVO" | "DESCUENTO" | "APORTE" | "CONTRIBUCION" | "INFORMATIVO";
export const TIPOS_CONCEPTO: readonly TipoConcepto[] = ["REMUNERATIVO", "NO_REMUNERATIVO", "DESCUENTO", "APORTE", "CONTRIBUCION", "INFORMATIVO"];

// ---------------------------------------------------------------------------
// Reglas ya resueltas para un legajo y una fecha (entrada de calcularLegajo)
// ---------------------------------------------------------------------------

export interface ConceptoRegla {
  idconcepto?: string | null;
  idconceptoversion?: string | null;
  /** Código del recibo. Empieza con dígito (así lo distingue `c<codigo>` en las fórmulas). */
  codigo: string;
  descripcion: string;
  tipo: TipoConcepto;
  formula: string | null;
  formulaCantidad?: string | null;
  condicion?: string | null;
  ordenCalculo: number;
  imprimeRecibo: boolean;
  modoRedondeo: ModoRedondeo;
  decimalesRedondeo: number;
  /** Bases que integra, con signo 1 o -1. */
  bases: { base: string; signo: number }[];
  /** Códigos de conceptos declarados como dependencia (se suman a los que se infieren de las fórmulas). */
  dependencias: string[];
  /** Variables `param.*` de este concepto (convenio pisado por empresa). Decimales como string. */
  parametros: Record<string, string>;
}

export interface EscalaRegla {
  idcategoria?: number | null;
  idescala?: string | null;
  basico: string;
  /** Adicionales convencionales: `escala.<clave>`. */
  valores: Record<string, string>;
}

export interface ReglasCalculo {
  /** YYYY-MM-DD */
  fechaReglas: string;
  conceptos: ConceptoRegla[];
  /** `legal.<clave>` -> valor vigente a fechaReglas (la clave puede llevar puntos: "demo.tope_base_a"). */
  parametrosLegales: Record<string, string>;
  escala: EscalaRegla | null;
}

// ---------------------------------------------------------------------------
// Entradas y resultado
// ---------------------------------------------------------------------------

/** Variables de entrada (lista cerrada, ver variables.ts). Decimales como string. */
export type EntradasLegajo = Record<string, DecimalEntrada>;

export interface ItemCalculado {
  codigo: string;
  idconcepto: string | null;
  idconceptoversion: string | null;
  descripcion: string;
  tipo: TipoConcepto;
  imprimeRecibo: boolean;
  /** Posición en el orden de cálculo, desde 1. */
  orden: number;
  cantidad: Decimal | null;
  /** Valor de la primera variable `base.*` que lee la fórmula (para mostrar en el recibo); null si no usa ninguna. */
  base: Decimal | null;
  importe: Decimal;
  importeSinRedondeo: Decimal;
  modoRedondeo: ModoRedondeo;
  decimalesRedondeo: number;
  formula: string;
  formulaCantidad: string | null;
  condicion: string | null;
  /** Variables leídas -> valor, decimales como string. */
  entradas: Record<string, string>;
  bases: { base: string; signo: number }[];
}

export interface TotalesLegajo {
  remunerativo: Decimal;
  noRemunerativo: Decimal;
  /** DESCUENTO + APORTE */
  descuentos: Decimal;
  contribuciones: Decimal;
  neto: Decimal;
}

export interface ConceptoOmitido {
  codigo: string;
  motivo: "CONDICION_FALSA" | "IMPORTE_CERO";
}

export interface ResultadoLegajo {
  items: ItemCalculado[];
  bases: { codigo: string; importe: Decimal }[];
  totales: TotalesLegajo;
  omitidos: ConceptoOmitido[];
  /** Códigos en el orden en que se calcularon. */
  ordenCalculo: string[];
}
