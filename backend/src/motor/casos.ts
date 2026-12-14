// Runner de casos de referencia (tabla casos_referencia): puro, recibe los
// casos ya cargados y compara contra lo que calcula el motor.
import { calcularLegajo } from "./calculo";
import { aDecimal, aTexto, Decimal } from "./decimal";
import { agregarNovedades, aniosCompletos, entradasCalendario, fechaReferenciaAntiguedad, mesesCompletos } from "./entradas";
import type { ReglasCalculo, ResultadoLegajo } from "./tipos";

export interface EntradaCaso {
  /** Para derivar anios_antiguedad y meses_antiguedad a la fecha de reglas. */
  fechaIngreso?: string;
  /** Egreso (opcional): corta la antigüedad y los días liquidados del mes. */
  fechaEgreso?: string;
  /** true: deriva dias_periodo, dias_vinculo y dias_liquidados (base 30) tomando como período el mes de la fecha de reglas. */
  derivarDias?: boolean;
  /** Se suman por claveRegla (ver tipos_novedad.clave_regla). */
  novedades?: { claveRegla: string; valor: string }[];
  /** Variables de entrada ya calculadas (pisan a las derivadas). */
  entradas?: Record<string, string>;
}

export interface CasoReferenciaDatos {
  nmcaso: string;
  fechaReglas: string;
  entrada: EntradaCaso;
  reglas: ReglasCalculo;
  netoEsperado: string;
  itemsEsperados?: { codigo: string; importe: string }[];
  /** Tolerancia aceptada sobre el neto y sobre cada importe. "0" = exacto. */
  tolerancia?: string;
}

export interface ResultadoCaso {
  nmcaso: string;
  ok: boolean;
  diferencias: string[];
  resultado?: ResultadoLegajo;
}

export function entradasDeCaso(caso: CasoReferenciaDatos): Record<string, string> {
  const e = caso.entrada;
  const derivadas: Record<string, string> = {};
  if (e.fechaIngreso) {
    const ref = fechaReferenciaAntiguedad(caso.fechaReglas, e.fechaEgreso ?? null);
    derivadas.anios_antiguedad = String(aniosCompletos(e.fechaIngreso, ref));
    derivadas.meses_antiguedad = String(mesesCompletos(e.fechaIngreso, ref));
  }
  const novedades = agregarNovedades(e.novedades ?? []);
  if (e.fechaIngreso && e.derivarDias) {
    // El período del caso es el mes calendario de la fecha de reglas.
    const [anio, mes] = caso.fechaReglas.split("-").map(Number);
    const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    const p = (d: number) => `${caso.fechaReglas.slice(0, 8)}${String(d).padStart(2, "0")}`;
    Object.assign(derivadas, entradasCalendario({ fechaDesde: p(1), fechaHasta: p(ultimo) }, e.fechaIngreso, e.fechaEgreso ?? null, novedades.ausencias_injustificadas ?? "0"));
  }
  return { ...derivadas, ...novedades, ...(e.entradas ?? {}) };
}

export function ejecutarCasoReferencia(caso: CasoReferenciaDatos): ResultadoCaso {
  const tol = aDecimal(caso.tolerancia ?? "0", "tolerancia");
  const dif: string[] = [];
  let resultado: ResultadoLegajo;
  try {
    resultado = calcularLegajo(entradasDeCaso(caso), caso.reglas);
  } catch (e) {
    return { nmcaso: caso.nmcaso, ok: false, diferencias: [`el motor falló: ${(e as Error).message}`] };
  }

  const fuera = (a: Decimal, b: Decimal) => a.minus(b).abs().gt(tol);
  const neto = aDecimal(caso.netoEsperado, "netoEsperado");
  if (fuera(resultado.totales.neto, neto)) dif.push(`neto: esperado ${aTexto(neto)}, calculado ${aTexto(resultado.totales.neto)}`);

  if (caso.itemsEsperados) {
    const calculados = new Map(resultado.items.map((i) => [i.codigo, i.importe]));
    const esperados = new Set<string>();
    for (const e of caso.itemsEsperados) {
      esperados.add(e.codigo);
      const c = calculados.get(e.codigo);
      if (!c) dif.push(`ítem ${e.codigo}: esperado ${e.importe}, el motor no lo generó`);
      else if (fuera(c, aDecimal(e.importe, `ítem ${e.codigo}`))) dif.push(`ítem ${e.codigo}: esperado ${e.importe}, calculado ${aTexto(c)}`);
    }
    for (const [codigo, importe] of calculados) if (!esperados.has(codigo)) dif.push(`ítem ${codigo}: el motor lo generó (${aTexto(importe)}) y no estaba en lo esperado`);
  }
  return { nmcaso: caso.nmcaso, ok: dif.length === 0, diferencias: dif, resultado };
}

export function ejecutarCasosReferencia(casos: CasoReferenciaDatos[]): ResultadoCaso[] {
  return casos.map(ejecutarCasoReferencia);
}
