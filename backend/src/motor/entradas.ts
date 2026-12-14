// Ayudas para armar las variables de entrada de un legajo (funciones puras).
import { Decimal, aDecimal, aTexto, type DecimalEntrada } from "./decimal";
import { ErrorMotor } from "./errores";

function partes(fecha: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) throw new ErrorMotor("ENTRADA_INVALIDA", `fecha inválida "${fecha}" (se espera YYYY-MM-DD)`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Meses completos entre dos fechas YYYY-MM-DD (0 si la referencia es anterior al ingreso). */
export function mesesCompletos(fechaIngreso: string, fechaReferencia: string): number {
  const [ya, ma, da] = partes(fechaIngreso);
  const [yb, mb, db] = partes(fechaReferencia);
  const meses = (yb - ya) * 12 + (mb - ma) - (db < da ? 1 : 0);
  return Math.max(0, meses);
}

/** Años completos de antigüedad a la fecha de referencia. */
export function aniosCompletos(fechaIngreso: string, fechaReferencia: string): number {
  return Math.floor(mesesCompletos(fechaIngreso, fechaReferencia) / 12);
}

/** Suma las novedades por clave_regla (varias novedades del mismo tipo se acumulan). */
export function agregarNovedades(novedades: { claveRegla: string; valor: DecimalEntrada }[]): Record<string, string> {
  const acum = new Map<string, Decimal>();
  for (const n of novedades) acum.set(n.claveRegla, (acum.get(n.claveRegla) ?? new Decimal(0)).plus(aDecimal(n.valor, `novedad ${n.claveRegla}`)));
  return Object.fromEntries([...acum.entries()].map(([k, v]) => [k, aTexto(v)]));
}

// ---------------------------------------------------------------------------
// Mes parcial: base 30 días (Comercio, CCT 130/75)
// ---------------------------------------------------------------------------

/** Días de la base de liquidación mensual (el mes siempre vale 30, tenga 28, 29, 30 o 31 días). */
export const DIAS_BASE_MES = 30;

const diasDelMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0)).getUTCDate();

/**
 * Días de vínculo del legajo dentro del período, en base 30 (`dias_vinculo`).
 *
 * Reglas para un período que es un mes calendario completo:
 * - Si el legajo estuvo todo el mes (ingresó antes o el día 1, y no egresó antes del último día): 30,
 *   también en febrero y en meses de 31 días.
 * - Ingreso el día d: 30 - (d - 1)  (el día 31 cuenta como 30: queda 1 día). Ej.: ingreso el 16 -> 15 días.
 * - Egreso el día d (si no es el último día del mes): min(d, 30). Ej.: egreso el 15 -> 15 días.
 * - Ingreso y egreso en el mismo mes: egreso - ingreso + 1 con esa misma regla.
 * - Fuera del vínculo (ingresa después del período o egresó antes): 0.
 *
 * Si el período no es un mes calendario completo (p. ej. una quincena) se cuentan los días corridos del tramo, con tope 30.
 * Todas las fechas son YYYY-MM-DD.
 */
export function diasVinculoBase30(periodo: { fechaDesde: string; fechaHasta: string }, fechaIngreso: string, fechaEgreso: string | null): number {
  const [ya, ma, da] = partes(periodo.fechaDesde);
  const [yb, mb, db] = partes(periodo.fechaHasta);
  partes(fechaIngreso);
  if (fechaEgreso) partes(fechaEgreso);
  const inicio = fechaIngreso > periodo.fechaDesde ? fechaIngreso : periodo.fechaDesde;
  const finVinculo = fechaEgreso && fechaEgreso < periodo.fechaHasta ? fechaEgreso : periodo.fechaHasta;
  if (finVinculo < inicio) return 0;

  const mesCompleto = ya === yb && ma === mb && da === 1 && db === diasDelMes(yb, mb);
  if (!mesCompleto) {
    const ms = (f: string) => { const [y, m, d] = partes(f); return Date.UTC(y, m - 1, d); };
    return Math.min(DIAS_BASE_MES, Math.round((ms(finVinculo) - ms(inicio)) / 86400000) + 1);
  }
  const diaInicio = inicio === periodo.fechaDesde ? 1 : Math.min(partes(inicio)[2], DIAS_BASE_MES);
  const diaFin = finVinculo === periodo.fechaHasta ? DIAS_BASE_MES : Math.min(partes(finVinculo)[2], DIAS_BASE_MES);
  return Math.max(0, diaFin - diaInicio + 1);
}

/**
 * Entradas de calendario de un legajo para un período:
 * - `dias_periodo`: días corridos del período (28 a 31). No se usa para prorratear: es informativo.
 * - `dias_vinculo`: días del vínculo en base 30 (ver diasVinculoBase30).
 * - `dias_liquidados`: `dias_vinculo` menos las ausencias injustificadas, sin bajar de 0. Es lo que se multiplica por el básico diario.
 */
export function entradasCalendario(
  periodo: { fechaDesde: string; fechaHasta: string },
  fechaIngreso: string,
  fechaEgreso: string | null,
  ausenciasInjustificadas: DecimalEntrada = "0",
): { dias_periodo: string; dias_vinculo: string; dias_liquidados: string } {
  const ms = (f: string) => { const [y, m, d] = partes(f); return Date.UTC(y, m - 1, d); };
  const vinculo = diasVinculoBase30(periodo, fechaIngreso, fechaEgreso);
  const liquidados = Decimal.max(new Decimal(0), new Decimal(vinculo).minus(aDecimal(ausenciasInjustificadas, "ausencias_injustificadas")));
  return {
    dias_periodo: String(Math.round((ms(periodo.fechaHasta) - ms(periodo.fechaDesde)) / 86400000) + 1),
    dias_vinculo: String(vinculo),
    dias_liquidados: aTexto(liquidados),
  };
}

/**
 * Fecha a la que se mide la antigüedad: la de reglas, o el egreso si fue antes
 * (quien egresó el día 10 no suma el aniversario del día 20).
 */
export function fechaReferenciaAntiguedad(fechaReglas: string, fechaEgreso: string | null): string {
  return fechaEgreso && fechaEgreso < fechaReglas ? fechaEgreso : fechaReglas;
}
