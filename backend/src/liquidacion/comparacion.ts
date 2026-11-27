import { Decimal } from "../motor";

// Variación porcentual del neto contra el período anterior, con Decimal (nunca float).
//   (actual - anterior) / anterior * 100, redondeada a 2 decimales (half-up).
// null si no hay base de comparación (anterior en cero).
export function variacionPorcentual(actual: string, anterior: string): string | null {
  const b = new Decimal(anterior);
  if (b.isZero()) return null;
  return new Decimal(actual).minus(b).div(b).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export type TipoAlerta = "VARIACION" | "NUEVO" | "SIN_ANTERIOR_NETO" | "NO_LIQUIDADO";

export interface FilaComparacion {
  idlegajo: string;
  nrolegajo: number;
  apellidoNombre: string;
  netoActual: string | null;
  netoAnterior: string | null;
  variacion: string | null;
  alerta: TipoAlerta | null;
}

// Una alerta cuando el neto varía más que el umbral (en puntos porcentuales, sin signo) o
// cuando el legajo aparece o desaparece respecto del período anterior.
export function compararNetos(
  actuales: Array<{ idlegajo: string; nrolegajo: number; apellidoNombre: string; neto: string }>,
  anteriores: Array<{ idlegajo: string; nrolegajo: number; apellidoNombre: string; neto: string }>,
  umbral: string
): FilaComparacion[] {
  const previos = new Map(anteriores.map((a) => [a.idlegajo, a]));
  const vistos = new Set<string>();
  const filas: FilaComparacion[] = [];
  for (const a of actuales) {
    vistos.add(a.idlegajo);
    const p = previos.get(a.idlegajo);
    if (!p) {
      filas.push({ idlegajo: a.idlegajo, nrolegajo: a.nrolegajo, apellidoNombre: a.apellidoNombre, netoActual: a.neto, netoAnterior: null, variacion: null, alerta: "NUEVO" });
      continue;
    }
    const v = variacionPorcentual(a.neto, p.neto);
    const alerta: TipoAlerta | null = v === null ? "SIN_ANTERIOR_NETO" : new Decimal(v).abs().gt(new Decimal(umbral)) ? "VARIACION" : null;
    filas.push({ idlegajo: a.idlegajo, nrolegajo: a.nrolegajo, apellidoNombre: a.apellidoNombre, netoActual: a.neto, netoAnterior: p.neto, variacion: v, alerta });
  }
  for (const p of anteriores) {
    if (!vistos.has(p.idlegajo)) filas.push({ idlegajo: p.idlegajo, nrolegajo: p.nrolegajo, apellidoNombre: p.apellidoNombre, netoActual: null, netoAnterior: p.neto, variacion: null, alerta: "NO_LIQUIDADO" });
  }
  return filas.sort((x, y) => x.nrolegajo - y.nrolegajo);
}
