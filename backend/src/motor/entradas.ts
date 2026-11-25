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
