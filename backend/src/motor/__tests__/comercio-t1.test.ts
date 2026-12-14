// T1 (Comercio, CCT 130/75): mes parcial en base 30, bases con detracción y fronteras de antigüedad.
// Los importes están escritos a mano a partir del recibo de referencia (docs/liquidacion-comercio-diseno.md, sección 1).
import { describe, expect, it } from "vitest";
import { calcularLegajo } from "../calculo";
import { ejecutarCasoReferencia, entradasDeCaso } from "../casos";
import { aniosCompletos, diasVinculoBase30, entradasCalendario, fechaReferenciaAntiguedad, mesesCompletos } from "../entradas";
import { ErrorMotor } from "../errores";
import type { ConceptoRegla, ReglasCalculo } from "../tipos";

const DIC = { fechaDesde: "2026-12-01", fechaHasta: "2026-12-31" };
const FEB = { fechaDesde: "2026-02-01", fechaHasta: "2026-02-28" };
const NOV = { fechaDesde: "2026-11-01", fechaHasta: "2026-11-30" };

type B = "JUBILACION" | "INSSJP" | "OBRA_SOCIAL" | "SINDICAL" | "ART" | "CONTRIBUCIONES";
function c(codigo: string, formula: string, p: Omit<Partial<ConceptoRegla>, "bases"> & { bases?: B[] } = {}): ConceptoRegla {
  const { bases, ...resto } = p;
  return {
    codigo, descripcion: `Concepto ${codigo}`, tipo: "REMUNERATIVO", formula, ordenCalculo: Number(codigo) || 0, imprimeRecibo: true,
    modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: (bases ?? []).map((b) => ({ base: b, signo: 1 as const })), dependencias: [], parametros: {}, ...resto,
  };
}
const todas: B[] = ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "SINDICAL", "ART"];
const soloNR: B[] = ["OBRA_SOCIAL", "SINDICAL", "ART"]; // las sumas NR no integran JUBILACION ni INSSJP

/** Catálogo mínimo de Comercio con las fórmulas del diseño (escala 1.291.680, detracción 7.003,68). */
function reglasComercio(extra: ConceptoRegla[] = [], legales: Record<string, string> = {}): ReglasCalculo {
  const nr = (pre: string, monto: string) => [
    c(`${pre}0`, "param.monto", { tipo: "NO_REMUNERATIVO", bases: soloNR, parametros: { monto } }),
    c(`${pre}1`, `c${pre}0 * 0.01 * anios_antiguedad`, { tipo: "NO_REMUNERATIVO", bases: soloNR }),
    c(`${pre}2`, `(c${pre}0 + c${pre}1) / 12`, { tipo: "NO_REMUNERATIVO", bases: soloNR }),
  ];
  return {
    fechaReglas: "2026-12-31",
    parametrosLegales: { detraccion_sipa: "7003.68", ...legales },
    escala: { basico: "1291680", valores: {} },
    conceptos: [
      c("0100", "basico_escala * dias_liquidados / 30", { bases: todas }),
      c("0110", "c0100 * 0.01 * anios_antiguedad", { bases: todas }),
      c("0120", "(c0100 + c0110) / 12", { bases: todas, condicion: "ausencias_injustificadas == 0" }),
      ...nr("020", "20000"),
      ...nr("021", "80000"),
      c("0300", "base.JUBILACION * 0.11", { tipo: "APORTE" }),
      c("0301", "base.JUBILACION * 0.03", { tipo: "APORTE" }),
      c("0310", "base.OBRA_SOCIAL * 0.03", { tipo: "APORTE" }),
      c("0311", "base.SINDICAL * 0.02", { tipo: "APORTE" }),
      c("0312", "base.SINDICAL * 0.005", { tipo: "APORTE" }),
      c("0400", "maximo(base.JUBILACION - legal.detraccion_sipa, 0) * 0.155", { tipo: "CONTRIBUCION", bases: ["CONTRIBUCIONES"] }),
      c("0401", "maximo(base.JUBILACION - legal.detraccion_sipa, 0) * 0.025", { tipo: "CONTRIBUCION", bases: ["CONTRIBUCIONES"] }),
      c("0402", "base.OBRA_SOCIAL * 0.06", { tipo: "CONTRIBUCION", bases: ["CONTRIBUCIONES"] }),
      ...extra,
    ],
  };
}
const dec = (r: ReturnType<typeof calcularLegajo>, cod: string) => r.items.find((i) => i.codigo === cod)?.importe.toFixed();
const base = (r: ReturnType<typeof calcularLegajo>, cod: string) => r.bases.find((b) => b.codigo === cod)?.importe.toFixed();
const falla = (f: () => unknown): ErrorMotor => {
  try { f(); } catch (e) { if (e instanceof ErrorMotor) return e; throw e; }
  throw new Error("se esperaba un ErrorMotor y no falló");
};

describe("mes parcial en base 30 (diasVinculoBase30)", () => {
  it("mes completo vale 30 en meses de 28, 30 y 31 días", () => {
    expect(diasVinculoBase30(DIC, "2016-12-01", null)).toBe(30);
    expect(diasVinculoBase30(FEB, "2010-05-17", null)).toBe(30);
    expect(diasVinculoBase30(NOV, "2010-05-17", null)).toBe(30);
  });
  it("ingreso a mitad de mes: 30 - (día - 1)", () => {
    expect(diasVinculoBase30(DIC, "2026-12-16", null)).toBe(15);
    expect(diasVinculoBase30(DIC, "2026-12-01", null)).toBe(30);
    expect(diasVinculoBase30(DIC, "2026-12-30", null)).toBe(1);
    expect(diasVinculoBase30(DIC, "2026-12-31", null)).toBe(1);
    expect(diasVinculoBase30(FEB, "2026-02-15", null)).toBe(16);
  });
  it("egreso a mitad de mes: min(día, 30); el último día del mes cuenta mes completo", () => {
    expect(diasVinculoBase30(DIC, "2020-01-01", "2026-12-15")).toBe(15);
    expect(diasVinculoBase30(DIC, "2020-01-01", "2026-12-30")).toBe(30);
    expect(diasVinculoBase30(DIC, "2020-01-01", "2026-12-31")).toBe(30);
    expect(diasVinculoBase30(FEB, "2020-01-01", "2026-02-28")).toBe(30);
    expect(diasVinculoBase30(FEB, "2020-01-01", "2026-02-10")).toBe(10);
    expect(diasVinculoBase30(DIC, "2020-01-01", "2027-03-01")).toBe(30); // egresa después: mes completo
  });
  it("ingreso y egreso en el mismo mes", () => {
    expect(diasVinculoBase30(DIC, "2026-12-10", "2026-12-20")).toBe(11);
    expect(diasVinculoBase30(DIC, "2026-12-10", "2026-12-31")).toBe(21);
  });
  it("sin vínculo en el período: 0", () => {
    expect(diasVinculoBase30(DIC, "2027-01-01", null)).toBe(0);
    expect(diasVinculoBase30(DIC, "2020-01-01", "2026-11-30")).toBe(0);
  });
  it("período que no es un mes calendario: días corridos con tope 30", () => {
    const q = { fechaDesde: "2026-12-01", fechaHasta: "2026-12-15" };
    expect(diasVinculoBase30(q, "2020-01-01", null)).toBe(15);
    expect(diasVinculoBase30(q, "2026-12-10", null)).toBe(6);
  });
  it("fecha inválida es ENTRADA_INVALIDA", () => {
    expect(falla(() => diasVinculoBase30(DIC, "01/12/2026", null)).codigo).toBe("ENTRADA_INVALIDA");
  });
});

describe("entradasCalendario", () => {
  it("dias_periodo sigue siendo corrido; dias_liquidados resta ausencias injustificadas sin bajar de 0", () => {
    expect(entradasCalendario(DIC, "2016-12-01", null)).toEqual({ dias_periodo: "31", dias_vinculo: "30", dias_liquidados: "30" });
    expect(entradasCalendario(FEB, "2016-12-01", null, "1")).toEqual({ dias_periodo: "28", dias_vinculo: "30", dias_liquidados: "29" });
    expect(entradasCalendario(DIC, "2026-12-16", null, "20")).toEqual({ dias_periodo: "31", dias_vinculo: "15", dias_liquidados: "0" });
  });
});

describe("básico prorrateado (escala 1.291.680, 10 años)", () => {
  const entradas = (p: ReturnType<typeof entradasCalendario>) => ({ ...p, anios_antiguedad: "10" });
  it("mes completo: 30 × 43.056 = 1.291.680,00 y el recibo de referencia cierra al centavo", () => {
    const r = calcularLegajo(entradas(entradasCalendario(DIC, "2016-12-01", null)), reglasComercio());
    expect(dec(r, "0100")).toBe("1291680");
    expect(dec(r, "0110")).toBe("129168");
    expect(dec(r, "0120")).toBe("118404");
    expect(dec(r, "0202")).toBe("1833.33");
    expect(dec(r, "0212")).toBe("7333.33");
    expect(r.totales.remunerativo.toFixed()).toBe("1539252");
    expect(r.totales.noRemunerativo.toFixed()).toBe("119166.66");
    expect(base(r, "OBRA_SOCIAL")).toBe("1658418.66"); // bruto
    expect(base(r, "JUBILACION")).toBe("1539252"); // NR no integra
    expect(dec(r, "0300")).toBe("169317.72");
    expect(dec(r, "0301")).toBe("46177.56");
    expect(dec(r, "0310")).toBe("49752.56");
    expect(dec(r, "0311")).toBe("33168.37");
    expect(dec(r, "0312")).toBe("8292.09");
    expect(r.totales.descuentos.toFixed()).toBe("306708.3");
    expect(r.totales.neto.toFixed()).toBe("1351710.36");
    expect(dec(r, "0400")).toBe("237498.49");
    expect(dec(r, "0401")).toBe("38306.21");
    expect(dec(r, "0402")).toBe("99505.12");
    expect(r.totales.contribuciones.toFixed()).toBe("375309.82");
  });
  it("ingreso el 16 de diciembre: 15 días × 43.056 = 645.840,00", () => {
    const r = calcularLegajo(entradas(entradasCalendario(DIC, "2026-12-16", null)), reglasComercio());
    expect(dec(r, "0100")).toBe("645840");
    expect(dec(r, "0110")).toBe("64584");
    expect(dec(r, "0120")).toBe("59202");
    expect(dec(r, "0300")).toBe("84658.86");
  });
  it("egreso el 10 de diciembre: 10 días = 430.560,00", () => {
    const r = calcularLegajo(entradas(entradasCalendario(DIC, "2016-12-01", "2026-12-10")), reglasComercio());
    expect(dec(r, "0100")).toBe("430560");
  });
  it("una ausencia injustificada: 29 días y sin presentismo", () => {
    const r = calcularLegajo({ ...entradas(entradasCalendario(DIC, "2016-12-01", null, "1")), ausencias_injustificadas: "1" }, reglasComercio());
    expect(dec(r, "0100")).toBe("1248624");
    expect(dec(r, "0110")).toBe("124862.4");
    expect(r.items.find((i) => i.codigo === "0120")).toBeUndefined();
    expect(r.omitidos).toContainEqual({ codigo: "0120", motivo: "CONDICION_FALSA" });
  });
  it("cuando no es múltiplo exacto no pierde centavos: se multiplica antes de dividir (7 días de 1.000.000)", () => {
    const rg: ReglasCalculo = { fechaReglas: "2026-12-31", parametrosLegales: {}, escala: { basico: "1000000", valores: {} }, conceptos: [c("0100", "basico_escala * dias_liquidados / 30")] };
    expect(dec(calcularLegajo({ dias_liquidados: "7" }, rg), "0100")).toBe("233333.33");
    expect(dec(calcularLegajo({ dias_liquidados: "14" }, rg), "0100")).toBe("466666.67");
  });
  it("el runner de casos deriva dias_vinculo y dias_liquidados desde fechaIngreso/fechaEgreso", () => {
    const entradas = entradasDeCaso({ nmcaso: "x", fechaReglas: "2026-12-31", netoEsperado: "0", reglas: reglasComercio(), entrada: { fechaIngreso: "2026-12-16", derivarDias: true, novedades: [{ claveRegla: "ausencias_injustificadas", valor: "2" }] } });
    expect(entradas).toMatchObject({ dias_periodo: "31", dias_vinculo: "15", dias_liquidados: "13", anios_antiguedad: "0" });
    const caso = ejecutarCasoReferencia({ nmcaso: "mitad de mes", fechaReglas: "2026-12-31", netoEsperado: "645840.00", reglas: { ...reglasComercio(), conceptos: [reglasComercio().conceptos[0]] }, entrada: { fechaIngreso: "2026-12-16", derivarDias: true } });
    expect(caso.diferencias).toEqual([]);
  });
});

describe("base con detracción y contribuciones sobre bases acumuladas", () => {
  it("maximo(base.JUBILACION - legal.detraccion_sipa, 0): la base se lee antes de calcular, sin ciclo", () => {
    const r = calcularLegajo({ ...entradasCalendario(DIC, "2016-12-01", null), anios_antiguedad: "10" }, reglasComercio());
    // 1.539.252,00 - 7.003,68 = 1.532.248,32
    expect(dec(r, "0400")).toBe("237498.49"); // × 15,5 %
    expect(dec(r, "0401")).toBe("38306.21"); // × 2,5 %
    expect(r.ordenCalculo.indexOf("0400")).toBeGreaterThan(r.ordenCalculo.indexOf("0120"));
    expect(r.items.find((i) => i.codigo === "0400")!.base!.toFixed()).toBe("1539252"); // `base` del ítem = base.JUBILACION leída
  });
  it("con un solo día liquidado la detracción se resta entera (no se prorratea)", () => {
    const r = calcularLegajo({ dias_liquidados: "1", anios_antiguedad: "0" }, reglasComercio()); // básico 43.056,00 + presentismo 3.588,00
    expect(base(r, "JUBILACION")).toBe("46644");
    expect(dec(r, "0400")).toBe("6144.25"); // (46.644,00 - 7.003,68) = 39.640,32 × 0,155
  });
  it("detracción mayor que el remunerativo: maximo(..., 0) da 0", () => {
    const r = calcularLegajo({ dias_liquidados: "1", anios_antiguedad: "0" }, reglasComercio([], { detraccion_sipa: "50000" }));
    expect(r.items.find((i) => i.codigo === "0400")).toBeUndefined();
    expect(r.omitidos).toContainEqual({ codigo: "0400", motivo: "IMPORTE_CERO" });
  });
  it("una contribución puede leer base.CONTRIBUCIONES si no la integra, y se calcula después de las que sí", () => {
    const extra = c("0405", "base.CONTRIBUCIONES * 0.01", { tipo: "INFORMATIVO" });
    const r = calcularLegajo({ ...entradasCalendario(DIC, "2016-12-01", null), anios_antiguedad: "10" }, reglasComercio([extra]));
    expect(base(r, "CONTRIBUCIONES")).toBe("375309.82"); // 237.498,49 + 38.306,21 + 99.505,12
    expect(dec(r, "0405")).toBe("3753.1");
    expect(r.ordenCalculo.indexOf("0405")).toBeGreaterThan(r.ordenCalculo.indexOf("0402"));
  });
  it("leer la base que uno mismo integra es CICLO_DEPENDENCIAS", () => {
    const e = falla(() => calcularLegajo({ dias_liquidados: "30", anios_antiguedad: "0" }, reglasComercio([c("0406", "base.CONTRIBUCIONES * 0.01", { tipo: "CONTRIBUCION", bases: ["CONTRIBUCIONES"] })])));
    expect(e.codigo).toBe("CICLO_DEPENDENCIAS");
  });
  it("un aporte que lee la base que integra otro aporte que a su vez la lee: ciclo detectado, no valor parcial", () => {
    const e = falla(() => calcularLegajo({ dias_liquidados: "30", anios_antiguedad: "0" }, reglasComercio([
      c("0407", "base.OBRA_SOCIAL * 0.01", { tipo: "APORTE", bases: ["OBRA_SOCIAL"] }),
    ])));
    expect(e.codigo).toBe("CICLO_DEPENDENCIAS");
  });
});

describe("fronteras de antigüedad", () => {
  it("el aniversario a mitad del período cuenta para todo el período si la fecha de reglas es el fin del período", () => {
    expect(aniosCompletos("2016-12-20", "2026-12-31")).toBe(10);
    expect(aniosCompletos("2016-12-20", "2026-12-19")).toBe(9); // con fecha de reglas anterior al aniversario, no
    expect(aniosCompletos("2016-12-20", "2026-12-20")).toBe(10); // el día del aniversario ya cuenta
    expect(mesesCompletos("2016-12-20", "2026-12-31")).toBe(120);
  });
  it("aniversario el primer día del mes siguiente: todavía no", () => {
    expect(aniosCompletos("2016-01-01", "2025-12-31")).toBe(9);
    expect(aniosCompletos("2016-01-01", "2026-01-01")).toBe(10);
  });
  it("ingreso el 29 de febrero o el 31: el aniversario cuenta recién cuando el día existe (queda el 1.º del mes siguiente)", () => {
    expect(aniosCompletos("2016-02-29", "2026-02-28")).toBe(9);
    expect(aniosCompletos("2016-02-29", "2026-03-01")).toBe(10);
    expect(mesesCompletos("2026-01-31", "2026-02-28")).toBe(0);
    expect(mesesCompletos("2026-01-31", "2026-03-31")).toBe(2);
  });
  it("sin años cumplidos o ingreso futuro: 0", () => {
    expect(aniosCompletos("2026-12-31", "2026-12-31")).toBe(0);
    expect(aniosCompletos("2027-01-01", "2026-12-31")).toBe(0);
  });
  it("quien egresa antes del aniversario no lo suma: se mide a la fecha de egreso", () => {
    expect(fechaReferenciaAntiguedad("2026-12-31", "2026-12-10")).toBe("2026-12-10");
    expect(fechaReferenciaAntiguedad("2026-12-31", "2027-01-05")).toBe("2026-12-31");
    expect(fechaReferenciaAntiguedad("2026-12-31", null)).toBe("2026-12-31");
    const caso = entradasDeCaso({ nmcaso: "x", fechaReglas: "2026-12-31", netoEsperado: "0", reglas: reglasComercio(), entrada: { fechaIngreso: "2016-12-20", fechaEgreso: "2026-12-10", derivarDias: true } });
    expect(caso.anios_antiguedad).toBe("9");
    expect(caso.dias_liquidados).toBe("10");
  });
});
