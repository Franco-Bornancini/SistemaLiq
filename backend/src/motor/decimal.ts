// Aritmética decimal del motor. decimal.js es la misma librería que usa
// Prisma.Decimal, pero acá se importa directo: el motor no depende de Prisma.
import DecimalBase from "decimal.js";
import { ErrorMotor } from "./errores";

// Clon propio: 40 dígitos significativos (las divisiones no pierden nada
// relevante) y half-up por defecto.
export const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
export type Decimal = InstanceType<typeof Decimal>;

export type ModoRedondeo = "NINGUNO" | "MATEMATICO" | "BANCARIO" | "ARRIBA" | "ABAJO";
export const MODOS_REDONDEO: readonly ModoRedondeo[] = ["NINGUNO", "MATEMATICO", "BANCARIO", "ARRIBA", "ABAJO"];

/** Cualquier cosa que se pueda leer como decimal sin pasar por number. */
export type DecimalEntrada = string | { toFixed(): string };

const RE_DECIMAL = /^-?\d+(\.\d+)?$/;

export function aDecimal(valor: DecimalEntrada, contexto = "valor"): Decimal {
  if (typeof valor === "string") {
    if (!RE_DECIMAL.test(valor.trim())) {
      throw new ErrorMotor("ENTRADA_INVALIDA", `${contexto}: "${valor}" no es un decimal válido (se espera un string como "1234.50")`, { contexto, valor });
    }
    return new Decimal(valor.trim());
  }
  if (valor && typeof valor === "object" && typeof valor.toFixed === "function") return new Decimal(valor.toFixed());
  throw new ErrorMotor("ENTRADA_INVALIDA", `${contexto}: no es un decimal (los number de JS no se aceptan)`, { contexto });
}

/** Decimal -> string sin notación exponencial y sin pérdida. */
export function aTexto(d: Decimal): string {
  return d.toFixed();
}

/**
 * Redondea según el modo del concepto.
 * MATEMATICO = half-up (en empate, se aleja del cero), BANCARIO = half-even,
 * ARRIBA = hacia +infinito (techo), ABAJO = hacia -infinito (piso).
 */
export function redondear(valor: Decimal, decimales: number, modo: ModoRedondeo): Decimal {
  if (modo === "NINGUNO") return valor;
  const rm =
    modo === "MATEMATICO" ? Decimal.ROUND_HALF_UP
    : modo === "BANCARIO" ? Decimal.ROUND_HALF_EVEN
    : modo === "ARRIBA" ? Decimal.ROUND_CEIL
    : Decimal.ROUND_FLOOR;
  return valor.toDecimalPlaces(decimales, rm);
}
