import { describe, expect, it } from "vitest";
import { Decimal } from "../decimal";
import { ErrorMotor } from "../errores";
import { evaluar } from "../formula/evaluador";
import { parsearFormula, variablesDe } from "../formula/parser";

const VARS: Record<string, string> = { a: "10", b: "3", x: "0", c0010: "1000" };
const ev = (f: string) => evaluar(parsearFormula(f), { variable: (n) => new Decimal(VARS[n] ?? "0") });
const num = (f: string) => (ev(f) as Decimal).toFixed();

function codigo(f: () => unknown): string {
  try { f(); } catch (e) { if (e instanceof ErrorMotor) return e.codigo; throw e; }
  return "NO_FALLO";
}

describe("fórmulas: aritmética con Decimal", () => {
  it("precedencia y paréntesis", () => {
    expect(num("2 + 3 * 4")).toBe("14");
    expect(num("(2 + 3) * 4")).toBe("20");
    expect(num("10 - 2 - 3")).toBe("5");
    expect(num("-a + 4")).toBe("-6");
    expect(num("--a")).toBe("10");
  });
  it("no usa float: 0.1 + 0.2 es exactamente 0.3", () => {
    expect(num("0.1 + 0.2")).toBe("0.3");
    expect(ev("0.1 + 0.2 == 0.3")).toBe(true);
    expect(num("10 / 4 * 4")).toBe("10");
  });
  it("división por cero es un error claro", () => {
    expect(codigo(() => ev("a / x"))).toBe("DIVISION_POR_CERO");
  });
});

describe("fórmulas: comparaciones y lógica", () => {
  it("comparaciones", () => {
    expect(ev("a > b")).toBe(true);
    expect(ev("a <= b")).toBe(false);
    expect(ev("a == 10")).toBe(true);
    expect(ev("a != 10")).toBe(false);
    expect(ev("a >= 10 y b < 4")).toBe(true);
  });
  it("y, o, no (en palabras y en símbolos)", () => {
    expect(ev("a > 1 && b > 5")).toBe(false);
    expect(ev("a > 1 || b > 5")).toBe(true);
    expect(ev("no (a > 1)")).toBe(false);
    expect(ev("!(a > 1) o verdadero")).toBe(true);
    expect(ev("falso o falso")).toBe(false);
  });
  it("no se encadenan comparaciones, ni se mezclan tipos", () => {
    expect(codigo(() => ev("1 < a < 20"))).toBe("FORMULA_SINTAXIS");
    expect(codigo(() => ev("a y b"))).toBe("TIPO_INVALIDO");
    expect(codigo(() => ev("a + (a > b)"))).toBe("TIPO_INVALIDO");
    expect(codigo(() => ev("a == (a > b)"))).toBe("TIPO_INVALIDO");
  });
});

describe("fórmulas: funciones", () => {
  it("redondear (half-up), tope, minimo, maximo, abs", () => {
    expect(num("redondear(2.345, 2)")).toBe("2.35");
    expect(num("redondear(2.5, 0)")).toBe("3");
    expect(num("redondear(-2.5, 0)")).toBe("-3");
    expect(num("tope(a, 4)")).toBe("4");
    expect(num("tope(a, 40)")).toBe("10");
    expect(num("minimo(a, b, 7)")).toBe("3");
    expect(num("maximo(a, b, 7)")).toBe("10");
    expect(num("abs(b - a)")).toBe("7");
  });
  it("si() es condicional y evalúa solo la rama elegida", () => {
    expect(num("si(a > b, 1, 2)")).toBe("1");
    expect(num("si(a < b, 1, 2)")).toBe("2");
    expect(num("si(x == 0, 5, a / x)")).toBe("5"); // la rama a/x no se evalúa
    expect(codigo(() => ev("si(a, 1, 2)"))).toBe("TIPO_INVALIDO");
  });
  it("función inexistente y aridad", () => {
    expect(codigo(() => parsearFormula("raiz(4)"))).toBe("FUNCION_INEXISTENTE");
    expect(codigo(() => parsearFormula("tope(1)"))).toBe("ARIDAD_INVALIDA");
    expect(codigo(() => parsearFormula("si(verdadero, 1)"))).toBe("ARIDAD_INVALIDA");
    expect(codigo(() => ev("redondear(1.5, 1.5)"))).toBe("TIPO_INVALIDO");
  });
});

describe("fórmulas: sintaxis", () => {
  it.each(["", "   ", "1 +", "(1 + 2", "1 + 2)", "1 2", "a = 1", "1.", "1a", "a $ b", "tope(1,", "y", "1 + * 2", "a.", "'x'"])(
    "rechaza %j",
    (f) => expect(codigo(() => parsearFormula(f))).toMatch(/FORMULA_SINTAXIS|FUNCION_INEXISTENTE|ARIDAD_INVALIDA/),
  );
  it("no ejecuta código: nada de eval ni de llamadas a funciones ajenas", () => {
    expect(codigo(() => parsearFormula("process.exit(1)"))).toBe("FUNCION_INEXISTENTE");
    expect(codigo(() => parsearFormula("constructor(1)()"))).toMatch(/FUNCION_INEXISTENTE|FORMULA_SINTAXIS/);
    expect(codigo(() => parsearFormula("toString()"))).toBe("FUNCION_INEXISTENTE");
  });
  it("variablesDe lista los nombres usados, con puntos", () => {
    const n = parsearFormula("tope(base.JUBILACION, legal.demo.tope_base_a) * legal.demo.alicuota_aporte_a + c0010");
    expect(variablesDe(n)).toEqual(["base.JUBILACION", "c0010", "legal.demo.alicuota_aporte_a", "legal.demo.tope_base_a"]);
  });
});
