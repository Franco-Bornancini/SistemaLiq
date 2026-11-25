import { describe, expect, it } from "vitest";
import { calcularLegajo } from "../calculo";
import { ErrorMotor } from "../errores";
import type { ConceptoRegla, ReglasCalculo } from "../tipos";

function c(codigo: string, formula: string, p: Partial<ConceptoRegla> = {}): ConceptoRegla {
  return {
    codigo, descripcion: `Concepto ${codigo}`, tipo: "REMUNERATIVO", formula, ordenCalculo: Number(codigo) || 0, imprimeRecibo: true,
    modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [], dependencias: [], parametros: {}, ...p,
  };
}
const reglas = (conceptos: ConceptoRegla[], extra: Partial<ReglasCalculo> = {}): ReglasCalculo => ({
  fechaReglas: "2026-10-31", conceptos, parametrosLegales: {}, escala: null, ...extra,
});
const falla = (f: () => unknown): ErrorMotor => {
  try { f(); } catch (e) { if (e instanceof ErrorMotor) return e; throw e; }
  throw new Error("se esperaba un ErrorMotor y no falló");
};
const importe = (r: ReturnType<typeof calcularLegajo>, cod: string) => r.items.find((i) => i.codigo === cod)?.importe.toFixed();

describe("orden de cálculo", () => {
  it("ordena por dependencias aunque ordenCalculo diga lo contrario", () => {
    const r = calcularLegajo({}, reglas([
      c("0030", "c0020 + 1", { ordenCalculo: 1 }),
      c("0020", "c0010 * 2", { ordenCalculo: 2 }),
      c("0010", "100", { ordenCalculo: 3 }),
    ]));
    expect(r.ordenCalculo).toEqual(["0010", "0020", "0030"]);
    expect(importe(r, "0030")).toBe("201");
  });
  it("ordenCalculo solo desempata entre independientes (y después el código)", () => {
    const r = calcularLegajo({}, reglas([c("0003", "1", { ordenCalculo: 5 }), c("0002", "1", { ordenCalculo: 5 }), c("0001", "1", { ordenCalculo: 9 })]));
    expect(r.ordenCalculo).toEqual(["0002", "0003", "0001"]);
  });
  it("las dependencias declaradas también ordenan", () => {
    const r = calcularLegajo({}, reglas([c("0001", "1", { ordenCalculo: 1, dependencias: ["0002"] }), c("0002", "1", { ordenCalculo: 9 })]));
    expect(r.ordenCalculo).toEqual(["0002", "0001"]);
  });
  it("base.X depende de todos los conceptos que integran X, sin declararlo", () => {
    const r = calcularLegajo({}, reglas([
      c("0900", "base.JUBILACION * 0.1", { tipo: "APORTE", ordenCalculo: 1 }),
      c("0010", "1000", { ordenCalculo: 50, bases: [{ base: "JUBILACION", signo: 1 }] }),
      c("0020", "500", { ordenCalculo: 60, bases: [{ base: "JUBILACION", signo: 1 }] }),
    ]));
    expect(r.ordenCalculo[2]).toBe("0900");
    expect(importe(r, "0900")).toBe("150");
  });
  it("base con signo -1 resta", () => {
    const r = calcularLegajo({}, reglas([
      c("0010", "1000", { bases: [{ base: "JUBILACION", signo: 1 }] }),
      c("0020", "200", { bases: [{ base: "JUBILACION", signo: -1 }] }),
    ]));
    expect(r.bases.find((b) => b.codigo === "JUBILACION")!.importe.toFixed()).toBe("800");
  });
});

describe("ciclos", () => {
  it("ciclo directo entre dos conceptos", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "c0020 + 1"), c("0020", "c0010 + 1")])));
    expect(e.codigo).toBe("CICLO_DEPENDENCIAS");
    expect(e.message).toMatch(/0010 -> 0020 -> 0010/);
  });
  it("ciclo de tres, con un concepto ajeno que no participa", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "c0020"), c("0020", "c0030"), c("0030", "c0010"), c("0040", "5")])));
    expect(e.codigo).toBe("CICLO_DEPENDENCIAS");
    expect(e.detalle.ciclo).toEqual(["0010", "0020", "0030", "0010"]);
  });
  it("un concepto que se usa a sí mismo", () => {
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "c0010 + 1")]))).codigo).toBe("CICLO_DEPENDENCIAS");
  });
  it("ciclo a través de una base (usa base.X e integra X)", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "base.SAC * 0.5", { bases: [{ base: "SAC", signo: 1 }] })])));
    expect(e.codigo).toBe("CICLO_DEPENDENCIAS");
  });
  it("un ciclo declarado (no en la fórmula) también se detecta", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "1", { dependencias: ["0020"] }), c("0020", "1", { dependencias: ["0010"] })])));
    expect(e.codigo).toBe("CICLO_DEPENDENCIAS");
  });
});

describe("variables inexistentes y entradas", () => {
  it("nombre fuera de la lista cerrada", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "sueldo_mensual * 2")])));
    expect(e.codigo).toBe("VARIABLE_INEXISTENTE");
    expect(e.message).toMatch(/sueldo_mensual/);
    expect(e.message).toMatch(/0010/);
  });
  it("c<codigo> de un concepto que no está en las reglas", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "c0099 * 2")])));
    expect(e.codigo).toBe("VARIABLE_INEXISTENTE");
    expect(e.message).toMatch(/0099/);
  });
  it("param, legal y escala sin valor", () => {
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "param.x")]))).message).toMatch(/parámetro "x"/);
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "legal.demo.y")]))).message).toMatch(/demo\.y.*2026-10-31/);
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "escala.z")]))).message).toMatch(/escala/);
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "basico_escala")]))).codigo).toBe("VARIABLE_INEXISTENTE");
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "escala.z")], { escala: { basico: "1", valores: {} } }))).message).toMatch(/"z"/);
  });
  it("base inexistente y prefijo sin clave", () => {
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "base.NOEXISTE")]))).codigo).toBe("VARIABLE_INEXISTENTE");
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "legal.")]))).codigo).toMatch(/VARIABLE_INEXISTENTE|FORMULA_SINTAXIS/);
  });
  it("una base del catálogo sin aportes vale 0", () => {
    expect(importe(calcularLegajo({}, reglas([c("0010", "base.GANANCIAS + 7")])), "0010")).toBe("7");
  });
  it("entrada desconocida, inválida y estructural faltante", () => {
    expect(falla(() => calcularLegajo({ dias_trabajadoss: "1" }, reglas([c("0010", "1")]))).codigo).toBe("ENTRADA_DESCONOCIDA");
    expect(falla(() => calcularLegajo({ dias_trabajados: "abc" }, reglas([c("0010", "1")]))).codigo).toBe("ENTRADA_INVALIDA");
    expect(falla(() => calcularLegajo({ dias_trabajados: 1 as unknown as string }, reglas([c("0010", "1")]))).codigo).toBe("ENTRADA_INVALIDA");
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "anios_antiguedad * 2")]))).codigo).toBe("ENTRADA_FALTANTE");
  });
  it("las novedades ausentes valen 0", () => {
    const r = calcularLegajo({}, reglas([c("0010", "dias_trabajados + horas_extra_50 + 1")]));
    expect(importe(r, "0010")).toBe("1");
  });
  it("errores de evaluación llevan el concepto y el campo", () => {
    const e = falla(() => calcularLegajo({ dias_trabajados: "0" }, reglas([c("0010", "100 / dias_trabajados")])));
    expect(e.codigo).toBe("DIVISION_POR_CERO");
    expect(e.message).toMatch(/0010, formula/);
  });
  it("sintaxis inválida se informa antes de calcular nada", () => {
    const e = falla(() => calcularLegajo({}, reglas([c("0010", "1"), c("0020", "1 +")])));
    expect(e.codigo).toBe("FORMULA_SINTAXIS");
    expect(e.message).toMatch(/0020/);
  });
  it("reglas inválidas: código repetido, sin fórmula, decimales fuera de rango", () => {
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "1"), c("0010", "2")]))).codigo).toBe("REGLAS_INVALIDAS");
    expect(falla(() => calcularLegajo({}, reglas([c("A010", "1")]))).codigo).toBe("REGLAS_INVALIDAS");
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "1", { formula: null })]))).codigo).toBe("REGLAS_INVALIDAS");
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "1", { decimalesRedondeo: 7 })]))).codigo).toBe("REGLAS_INVALIDAS");
  });
});

describe("redondeo por concepto", () => {
  const con = (valor: string, modo: ConceptoRegla["modoRedondeo"], decimales = 2) =>
    calcularLegajo({ adelantos: valor }, reglas([c("0010", "adelantos", { modoRedondeo: modo, decimalesRedondeo: decimales })])).items[0];

  it("MATEMATICO (half-up)", () => {
    expect(con("10.005", "MATEMATICO").importe.toFixed()).toBe("10.01");
    expect(con("10.004", "MATEMATICO").importe.toFixed()).toBe("10");
  });
  it("BANCARIO (half-even)", () => {
    expect(con("10.005", "BANCARIO").importe.toFixed()).toBe("10");
    expect(con("10.015", "BANCARIO").importe.toFixed()).toBe("10.02");
  });
  it("ARRIBA y ABAJO", () => {
    expect(con("10.001", "ARRIBA").importe.toFixed()).toBe("10.01");
    expect(con("10.009", "ABAJO").importe.toFixed()).toBe("10");
  });
  it("NINGUNO conserva todos los decimales; importeSinRedondeo guarda 6", () => {
    const i = con("10.0049", "NINGUNO");
    expect(i.importe.toFixed()).toBe("10.0049");
    expect(i.importeSinRedondeo.toFixed()).toBe("10.0049");
  });
  it("decimales configurables y el sin redondear queda registrado", () => {
    const i = con("1234.5678", "MATEMATICO", 0);
    expect(i.importe.toFixed()).toBe("1235");
    expect(i.importeSinRedondeo.toFixed()).toBe("1234.5678");
    expect(con("1234.5678", "MATEMATICO", 3).importe.toFixed()).toBe("1234.568");
  });
  it("las bases y los totales usan los importes ya redondeados", () => {
    const r = calcularLegajo({ adelantos: "10.005" }, reglas([c("0010", "adelantos", { bases: [{ base: "SAC", signo: 1 }] })]));
    expect(r.bases.find((b) => b.codigo === "SAC")!.importe.toFixed()).toBe("10.01");
    expect(r.totales.remunerativo.toFixed()).toBe("10.01");
  });
  it("sin errores de float en cadenas de multiplicaciones", () => {
    const r = calcularLegajo({}, reglas([c("0010", "1100000 * 0.01 * 11 * 1.1")]));
    expect(importe(r, "0010")).toBe("133100");
  });
});

describe("condiciones, cantidad y omitidos", () => {
  it("condición falsa: sin ítem, vale 0 para los dependientes y queda registrado", () => {
    const r = calcularLegajo({ ausencias_injustificadas: "1" }, reglas([
      c("0010", "1000"),
      c("0020", "c0010 * 0.1", { condicion: "ausencias_injustificadas == 0" }),
      c("0030", "c0020 + 5"),
    ]));
    expect(r.items.map((i) => i.codigo)).toEqual(["0010", "0030"]);
    expect(importe(r, "0030")).toBe("5");
    expect(r.omitidos).toEqual([{ codigo: "0020", motivo: "CONDICION_FALSA" }]);
  });
  it("condición con y/o y comparaciones", () => {
    const f = (n: string) => calcularLegajo({ dias_trabajados: n }, reglas([c("0010", "100", { condicion: "dias_trabajados >= 10 y dias_trabajados <= 20" })])).items.length;
    expect(f("9")).toBe(0);
    expect(f("10")).toBe(1);
    expect(f("20")).toBe(1);
    expect(f("21")).toBe(0);
  });
  it("la condición tiene que ser booleana", () => {
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "1", { condicion: "5" })]))).codigo).toBe("TIPO_INVALIDO");
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "1 == 1")]))).codigo).toBe("TIPO_INVALIDO");
  });
  it("importe en cero sin cantidad no genera ítem", () => {
    const r = calcularLegajo({}, reglas([c("5900", "adelantos", { tipo: "DESCUENTO" })]));
    expect(r.items).toHaveLength(0);
    expect(r.omitidos).toEqual([{ codigo: "5900", motivo: "IMPORTE_CERO" }]);
  });
  it("formulaCantidad define la cantidad y la fórmula puede usarla", () => {
    const r = calcularLegajo({ horas_extra_50: "3.5" }, reglas([c("0200", "cantidad * 1500", { formulaCantidad: "horas_extra_50" })]));
    expect(r.items[0].cantidad!.toFixed()).toBe("3.5");
    expect(r.items[0].importe.toFixed()).toBe("5250");
    expect(r.items[0].entradas).toEqual({ horas_extra_50: "3.5", cantidad: "3.5" });
  });
  it("`cantidad` sin formulaCantidad es un error", () => {
    expect(falla(() => calcularLegajo({}, reglas([c("0010", "cantidad")]))).codigo).toBe("VARIABLE_INEXISTENTE");
  });
  it("el ítem registra base, fórmula y entradas con decimales como string", () => {
    const r = calcularLegajo({}, reglas([
      c("0010", "1000.50", { bases: [{ base: "JUBILACION", signo: 1 }] }),
      c("5010", "tope(base.JUBILACION, legal.t) * legal.a", { tipo: "APORTE" }),
    ], { parametrosLegales: { t: "800", a: "0.110000" } }));
    const i = r.items.find((x) => x.codigo === "5010")!;
    expect(i.base!.toFixed()).toBe("1000.5");
    expect(i.formula).toBe("tope(base.JUBILACION, legal.t) * legal.a");
    expect(i.entradas).toEqual({ "base.JUBILACION": "1000.5", "legal.t": "800", "legal.a": "0.11" });
    expect(i.importe.toFixed()).toBe("88");
  });
});

describe("totales", () => {
  it("neto = remunerativo + no remunerativo - descuentos - aportes; contribuciones e informativos aparte", () => {
    const r = calcularLegajo({}, reglas([
      c("0010", "1000"), c("0020", "200", { tipo: "NO_REMUNERATIVO" }), c("5010", "110", { tipo: "APORTE" }),
      c("5900", "40", { tipo: "DESCUENTO" }), c("9010", "300", { tipo: "CONTRIBUCION" }), c("9900", "999", { tipo: "INFORMATIVO" }),
    ]));
    expect(r.totales.remunerativo.toFixed()).toBe("1000");
    expect(r.totales.noRemunerativo.toFixed()).toBe("200");
    expect(r.totales.descuentos.toFixed()).toBe("150");
    expect(r.totales.contribuciones.toFixed()).toBe("300");
    expect(r.totales.neto.toFixed()).toBe("1050");
  });
  it("es determinista: dos corridas dan el mismo resultado", () => {
    const rs = reglas([c("0010", "1000"), c("0020", "c0010 * 0.07")]);
    const norm = (x: ReturnType<typeof calcularLegajo>) => JSON.stringify(x);
    expect(norm(calcularLegajo({}, rs))).toBe(norm(calcularLegajo({}, rs)));
  });
});
