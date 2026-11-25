import { Decimal } from "../decimal";
import { ErrorMotor } from "../errores";
import type { Nodo } from "./parser";

export type Valor = Decimal | boolean;

export interface ContextoEvaluacion {
  /** Valor de una variable. Debe lanzar ErrorMotor si no existe. */
  variable(nombre: string): Decimal;
}

const esNum = (v: Valor): v is Decimal => typeof v !== "boolean";

function num(v: Valor, donde: string): Decimal {
  if (!esNum(v)) throw new ErrorMotor("TIPO_INVALIDO", `${donde} espera un número y recibió un booleano`);
  return v;
}
function bool(v: Valor, donde: string): boolean {
  if (esNum(v)) throw new ErrorMotor("TIPO_INVALIDO", `${donde} espera un booleano (una comparación) y recibió un número`);
  return v;
}

export function evaluar(n: Nodo, ctx: ContextoEvaluacion): Valor {
  switch (n.t) {
    case "num": return n.v;
    case "bool": return n.v;
    case "var": return ctx.variable(n.nombre);
    case "neg": return num(evaluar(n.e, ctx), "el signo -").neg();
    case "no": return !bool(evaluar(n.e, ctx), "no");
    case "bin": return binario(n, ctx);
    case "call": return llamada(n, ctx);
  }
}

function binario(n: Extract<Nodo, { t: "bin" }>, ctx: ContextoEvaluacion): Valor {
  if (n.op === "y") return bool(evaluar(n.l, ctx), "y") && bool(evaluar(n.r, ctx), "y");
  if (n.op === "o") return bool(evaluar(n.l, ctx), "o") || bool(evaluar(n.r, ctx), "o");
  const l = evaluar(n.l, ctx);
  const r = evaluar(n.r, ctx);
  if (n.op === "==" || n.op === "!=") {
    if (esNum(l) !== esNum(r)) throw new ErrorMotor("TIPO_INVALIDO", `no se puede comparar un número con un booleano (${n.op})`);
    const eq = esNum(l) && esNum(r) ? l.eq(r) : l === r;
    return n.op === "==" ? eq : !eq;
  }
  const a = num(l, n.op);
  const b = num(r, n.op);
  switch (n.op) {
    case "+": return a.plus(b);
    case "-": return a.minus(b);
    case "*": return a.times(b);
    case "/":
      if (b.isZero()) throw new ErrorMotor("DIVISION_POR_CERO", "división por cero");
      return a.div(b);
    case "<": return a.lt(b);
    case "<=": return a.lte(b);
    case ">": return a.gt(b);
    case ">=": return a.gte(b);
  }
  throw new ErrorMotor("FORMULA_SINTAXIS", `operador desconocido ${n.op}`);
}

function llamada(n: Extract<Nodo, { t: "call" }>, ctx: ContextoEvaluacion): Valor {
  const { fn, args } = n;
  if (fn === "si") {
    // Las ramas se evalúan perezosamente: la que no se elige no puede fallar.
    return bool(evaluar(args[0], ctx), "si") ? evaluar(args[1], ctx) : evaluar(args[2], ctx);
  }
  const v = args.map((a) => num(evaluar(a, ctx), `${fn}()`));
  switch (fn) {
    case "redondear": {
      const d = v[1];
      if (!d.isInteger() || d.lt(0) || d.gt(10)) throw new ErrorMotor("TIPO_INVALIDO", `redondear(): los decimales deben ser un entero entre 0 y 10 (llegó ${d.toFixed()})`);
      return v[0].toDecimalPlaces(d.toNumber(), Decimal.ROUND_HALF_UP);
    }
    case "tope": return Decimal.min(v[0], v[1]);
    case "minimo": return Decimal.min(...v);
    case "maximo": return Decimal.max(...v);
    case "abs": return v[0].abs();
  }
  throw new ErrorMotor("FUNCION_INEXISTENTE", `la función "${fn}" no existe`);
}
