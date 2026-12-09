import { describe, expect, it } from "vitest";
import { validarFormulas, conceptosUsados } from "../validators/formulas";
import { planificarTramo, type Tramo } from "../services/vigencias";

const ctx = { codigoPropio: "0030", codigosVisibles: new Set(["0010", "0020", "0030"]) };
const errores = (e: Parameters<typeof validarFormulas>[0]) => validarFormulas(e, ctx).errores.map((x) => `${x.campo}: ${x.mensaje}`);

describe("validación de fórmulas al guardar", () => {
  it("acepta las fórmulas del demo y devuelve las variables", () => {
    const r = validarFormulas(
      { formula: "(c0010 + c0020) * param.porcentaje_presentismo", condicion: "ausencias_injustificadas == 0 y anios_antiguedad > 1" },
      ctx
    );
    expect(r.errores).toEqual([]);
    expect(r.variables).toContain("param.porcentaje_presentismo");
    expect(errores({ formula: "tope(base.JUBILACION, legal.demo.tope) * si(c0010 > 0, 1, 0)" })).toEqual([]);
    expect(errores({ formula: "cantidad * escala.valor_viatico", formulaCantidad: "dias_trabajados" })).toEqual([]);
  });

  it.each([
    [{ formula: "c0010 *" }, "termina antes"],
    [{ formula: "sueldo * 2" }, "no existe"],
    [{ formula: "c0099" }, "código 0099"],
    [{ formula: "c0030 + 1" }, "a sí mismo"],
    [{ formula: "base.NADA" }, "base"],
    [{ formula: "cantidad * 2" }, "cantidad"],
    [{ formula: "c0010 > 0" }, "número"],
    [{ condicion: "c0010 + 1" }, "condición"],
    [{ formula: "si(c0010 > 0, 1, verdadero)" }, "mismo tipo"],
    [{ formula: "(c0010 > 0) + 1" }, "espera un numero"],
    [{ formula: "eval(1)" }, "no existe"],
  ])("rechaza %j", (exps, texto) => {
    expect(errores(exps).join(" ")).toContain(texto);
  });

  it("encuentra los conceptos que usa una fórmula", () => {
    expect([...conceptosUsados("c0010 + c0020", null, "c0030 > 0", "esto no ( parsea")].sort()).toEqual(["0010", "0020", "0030"]);
  });
});

describe("tramos de vigencia", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const t = (id: number, desde: string, hasta: string | null): Tramo => ({ id: BigInt(id), vigenteDesde: d(desde), vigenteHasta: hasta ? d(hasta) : null });

  it("cierra el tramo abierto el día anterior", () => {
    const r = planificarTramo([t(1, "2026-01-01", null)], { vigenteDesde: d("2026-03-01") });
    expect(r.cerrar).toEqual({ id: 1n, vigenteHasta: d("2026-02-28") });
  });

  it("no cierra nada si no se superpone (hueco o historia anterior)", () => {
    expect(planificarTramo([t(1, "2026-01-01", "2026-01-31")], { vigenteDesde: d("2026-03-01") }).cerrar).toBeNull();
    expect(planificarTramo([t(1, "2026-06-01", null)], { vigenteDesde: d("2026-01-01"), vigenteHasta: d("2026-05-31") }).cerrar).toBeNull();
  });

  it("rechaza pisar un tramo que empieza después o el mismo día", () => {
    expect(() => planificarTramo([t(1, "2026-06-01", null)], { vigenteDesde: d("2026-01-01") })).toThrow(/2026-06-01/);
    expect(() => planificarTramo([t(1, "2026-01-01", null)], { vigenteDesde: d("2026-01-01") })).toThrow(/2026-01-01/);
  });

  it("rechaza partir un tramo al medio y un rango invertido", () => {
    expect(() => planificarTramo([t(1, "2026-01-01", "2026-12-31")], { vigenteDesde: d("2026-03-01"), vigenteHasta: d("2026-05-31") })).toThrow(/partiría/);
    expect(() => planificarTramo([], { vigenteDesde: d("2026-03-01"), vigenteHasta: d("2026-01-01") })).toThrow(/anterior/);
  });
});
