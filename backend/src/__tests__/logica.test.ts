import { describe, expect, it } from "vitest";
import { resolverModulo, vigenteHoy } from "../services/modulos.service";
import { diffCampos } from "../services/auditoria.service";
import { cuitValido } from "../validators/comunes";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const on = { activo: true, desde: null, hasta: null };
const off = { activo: false, desde: null, hasta: null };

describe("resolución de módulos (empresa > grupo > apagado)", () => {
  const hoy = d("2026-10-15");
  it("sin ninguna fila está apagado", () => expect(resolverModulo(undefined, undefined, hoy)).toBe(false));
  it("manda el grupo si no hay fila de empresa", () => expect(resolverModulo(undefined, on, hoy)).toBe(true));
  it("la empresa apaga lo que el grupo enciende", () => expect(resolverModulo(off, on, hoy)).toBe(false));
  it("la empresa enciende lo que el grupo apaga", () => expect(resolverModulo(on, off, hoy)).toBe(true));
  it("respeta desde y hasta, inclusive", () => {
    const a = { activo: true, desde: d("2026-10-15"), hasta: d("2026-10-15") };
    expect(vigenteHoy(a, d("2026-10-14"))).toBe(false);
    expect(vigenteHoy(a, d("2026-10-15"))).toBe(true);
    expect(vigenteHoy(a, d("2026-10-16"))).toBe(false);
  });
  it("una fila vencida de empresa sigue mandando sobre la del grupo", () => {
    const vencida = { activo: true, desde: null, hasta: d("2026-01-01") };
    expect(resolverModulo(vencida, on, hoy)).toBe(false);
  });
});

describe("diff de auditoría", () => {
  it("no marca cambio cuando solo difiere vacío vs null", () => {
    expect(diffCampos({ telefono: null }, { telefono: "" }, ["telefono"])).toEqual([]);
  });
  it("compara fechas por valor y no por referencia", () => {
    expect(diffCampos({ f: new Date("2026-01-01") }, { f: new Date("2026-01-01") }, ["f"])).toEqual([]);
  });
  it("registra solo los campos que cambiaron", () => {
    expect(diffCampos({ a: 1, b: 2 }, { a: 1, b: 3 }, ["a", "b"])).toEqual([{ campo: "b", anterior: 2, nuevo: 3 }]);
  });
});

describe("CUIT", () => {
  it("acepta uno con dígito verificador correcto", () => expect(cuitValido("20111111112")).toBe(true));
  it("rechaza dígito verificador incorrecto", () => expect(cuitValido("20111111113")).toBe(false));
  it("rechaza formato inválido", () => {
    expect(cuitValido("2011111111")).toBe(false);
    expect(cuitValido("20-11111111-2")).toBe(false);
  });
});
