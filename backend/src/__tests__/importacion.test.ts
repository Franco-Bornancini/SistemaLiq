import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { ErrorCelda, parsearFecha, parsearNumero, soloDigitos } from "../importacion/valores";
import { leerPlanilla, LIMITES, tamanioDescomprimido } from "../importacion/lector";

describe("parsearNumero (formato argentino)", () => {
  const casos: Array<[unknown, string | null]> = [
    [22, "22"],
    [22.5, "22.5"],
    ["22", "22"],
    ["22,5", "22.5"],
    ["1.234,50", "1234.5"],
    ["1.234.567,89", "1234567.89"],
    ["1.500", "1500"], // un punto + 3 dígitos = miles
    ["12.5", "12.5"],
    ["12.25", "12.25"],
    ["1.234.567", "1234567"],
    ["$ 1.500,00", "1500"],
    ["  7  ", "7"],
    ["007", "7"],
    ["0,50", "0.5"],
    ["", null],
    [null, null],
    [undefined, null],
    ["   ", null],
  ];
  for (const [entrada, esperado] of casos) {
    it(`${JSON.stringify(entrada)} -> ${esperado}`, () => expect(parsearNumero(entrada)).toBe(esperado));
  }
  it("no usa notación científica", () => expect(parsearNumero(0.0000001)).not.toMatch(/e/i));
  for (const mal of ["abc", "12a", "1,2,3", "1.2.3", "12-3", "--1"]) {
    it(`rechaza ${JSON.stringify(mal)}`, () => expect(() => parsearNumero(mal)).toThrow(ErrorCelda));
  }
  it("rechaza NaN e infinito", () => {
    expect(() => parsearNumero(NaN)).toThrow(ErrorCelda);
    expect(() => parsearNumero(Infinity)).toThrow(ErrorCelda);
  });
});

describe("parsearFecha", () => {
  const iso = (d: Date | null) => d?.toISOString().slice(0, 10);
  it("dd/mm/aaaa (día primero)", () => expect(iso(parsearFecha("05/10/2026"))).toBe("2026-10-05"));
  it("aaaa-mm-dd", () => expect(iso(parsearFecha("2026-10-05"))).toBe("2026-10-05"));
  it("dd-mm-aaaa y dd.mm.aaaa", () => {
    expect(iso(parsearFecha("5-10-2026"))).toBe("2026-10-05");
    expect(iso(parsearFecha("05.10.2026"))).toBe("2026-10-05");
  });
  it("una Date de Excel se queda con el día en UTC", () => expect(iso(parsearFecha(new Date(Date.UTC(2026, 9, 5, 15))))).toBe("2026-10-05"));
  it("serial de Excel", () => expect(iso(parsearFecha(46300))).toBe("2026-10-05"));
  it("vacío es null", () => expect(parsearFecha("")).toBeNull());
  it("rechaza fechas imposibles", () => {
    expect(() => parsearFecha("31/02/2026")).toThrow(ErrorCelda);
    expect(() => parsearFecha("2026-13-01")).toThrow(ErrorCelda);
    expect(() => parsearFecha("mañana")).toThrow(ErrorCelda);
  });
  it("29/02 solo en año bisiesto", () => {
    expect(iso(parsearFecha("29/02/2028"))).toBe("2028-02-29");
    expect(() => parsearFecha("29/02/2026")).toThrow(ErrorCelda);
  });
});

describe("soloDigitos", () => {
  it("quita puntos y guiones", () => {
    expect(soloDigitos("20-12345678-3")).toBe("20123456783");
    expect(soloDigitos("12.345.678")).toBe("12345678");
  });
  it("números de Excel", () => expect(soloDigitos(1234)).toBe("1234"));
  it("vacío es null y letras fallan", () => {
    expect(soloDigitos("")).toBeNull();
    expect(() => soloDigitos("12a")).toThrow(ErrorCelda);
  });
});

async function xlsx(filas: unknown[][], hoja = "Novedades"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(hoja);
  filas.forEach((f) => ws.addRow(f));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("lector de planillas", () => {
  it("lee un CSV con ';' (Excel en español)", async () => {
    const p = await leerPlanilla(Buffer.from("Legajo;Días;Hs 50%\r\n1;22;0\r\n2;20;4,5\r\n"), "a.csv");
    expect(p.formato).toBe("CSV");
    expect(p.encabezados).toEqual(["Legajo", "Días", "Hs 50%"]);
    expect(p.filas).toHaveLength(2);
    expect(p.filas[1]).toEqual({ fila: 3, celdas: { Legajo: "2", Días: "20", "Hs 50%": "4,5" } });
  });
  it("detecta la coma como separador y quita el BOM", async () => {
    const p = await leerPlanilla(Buffer.from("﻿Legajo,Días\n1,22\n"), "a.csv");
    expect(p.encabezados).toEqual(["Legajo", "Días"]);
  });
  it("ignora filas vacías pero conserva el número real de fila", async () => {
    const p = await leerPlanilla(Buffer.from("Legajo;Días\n1;22\n;\n3;5\n"), "a.csv");
    expect(p.filas.map((f) => f.fila)).toEqual([2, 4]);
  });
  it("lee un .xlsx con números, texto y fechas", async () => {
    const buf = await xlsx([["Legajo", "Días", "Desde"], [1, 22, new Date(Date.UTC(2026, 9, 5))], ["2", "20,5", "05/10/2026"]]);
    const p = await leerPlanilla(buf, "a.xlsx");
    expect(p.formato).toBe("XLSX");
    expect(p.filas).toHaveLength(2);
    expect(p.filas[0].celdas.Legajo).toBe(1);
    expect(p.filas[1].celdas.Días).toBe("20,5");
  });
  it("elige la hoja pedida y la fila de encabezados", async () => {
    const buf = await xlsx([["Título", null], ["Legajo", "Días"], [1, 22]], "Otra");
    expect((await leerPlanilla(buf, "a.xlsx", { hoja: "Otra", filaEncabezado: 2 })).filas).toHaveLength(1);
    await expect(leerPlanilla(buf, "a.xlsx", { hoja: "NoExiste" })).rejects.toThrow(/hoja/);
  });
  it("resuelve fórmulas por su resultado", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("N");
    ws.addRow(["Legajo", "Días"]);
    ws.addRow([1, { formula: "10+12", result: 22 }]);
    const p = await leerPlanilla(Buffer.from(await wb.xlsx.writeBuffer()), "a.xlsx");
    expect(p.filas[0].celdas.Días).toBe(22);
  });
  it("rechaza encabezados repetidos, vacíos o sin datos", async () => {
    await expect(leerPlanilla(Buffer.from("A;A\n1;2\n"), "a.csv")).rejects.toThrow(/repetido/);
    await expect(leerPlanilla(Buffer.from("A;;B\n1;2;3\n"), "a.csv")).rejects.toThrow(/sin encabezado/);
    await expect(leerPlanilla(Buffer.from("A;B\n"), "a.csv")).rejects.toThrow(/no tiene filas de datos/);
    await expect(leerPlanilla(Buffer.alloc(0), "a.csv")).rejects.toThrow(/vacío/);
  });
  it("rechaza lo que no es xlsx ni csv", async () => {
    await expect(leerPlanilla(Buffer.from("MZ\0\0binario"), "a.csv")).rejects.toThrow(/no es un CSV de texto/);
    await expect(leerPlanilla(Buffer.from("A;B\n1;2\n"), "a.exe")).rejects.toThrow(/\.xlsx o \.csv/);
    await expect(leerPlanilla(await xlsx([["A"], [1]]), "a.csv")).rejects.toThrow(/\.xlsx/);
  });
  it("rechaza un .xlsx dañado", async () => {
    const buf = await xlsx([["A"], [1]]);
    await expect(leerPlanilla(buf.subarray(0, buf.length - 40), "a.xlsx")).rejects.toThrow(/dañado|No se pudo leer/);
  });
  it("corta un archivo demasiado grande y una planilla con demasiadas filas", async () => {
    await expect(leerPlanilla(Buffer.alloc(LIMITES.bytes + 1, 65), "a.csv")).rejects.toThrow(/supera/);
    const filas = "A;B\n" + Array.from({ length: LIMITES.filas + 1 }, (_, i) => `${i};1`).join("\n");
    await expect(leerPlanilla(Buffer.from(filas), "a.csv")).rejects.toThrow(/máximo de 5000 filas/);
  });
  it("calcula el tamaño descomprimido sin abrir el zip", async () => {
    const buf = await xlsx([["A"], [1]]);
    expect(tamanioDescomprimido(buf)).toBeGreaterThan(buf.length / 2);
    expect(tamanioDescomprimido(buf)).toBeLessThan(LIMITES.bytesDescomprimidos);
  });
});
