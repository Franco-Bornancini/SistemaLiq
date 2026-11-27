import { describe, expect, it } from "vitest";
import { compararNetos, variacionPorcentual } from "../liquidacion/comparacion";

describe("variacionPorcentual", () => {
  it("calcula con decimales exactos", () => {
    expect(variacionPorcentual("1100", "1000")).toBe("10.00");
    expect(variacionPorcentual("900", "1000")).toBe("-10.00");
    expect(variacionPorcentual("1000", "1000")).toBe("0.00");
    expect(variacionPorcentual("1234.50", "1000")).toBe("23.45");
  });
  it("redondea half-up a 2 decimales", () => {
    expect(variacionPorcentual("1000.05", "1000")).toBe("0.01"); // 0.005 -> 0.01
    expect(variacionPorcentual("1.0001", "1")).toBe("0.01");
  });
  it("no hay variación contra un neto anterior en cero", () => {
    expect(variacionPorcentual("500", "0")).toBeNull();
    expect(variacionPorcentual("500", "0.00")).toBeNull();
  });
  it("no pierde precisión con importes grandes", () => {
    expect(variacionPorcentual("123456789012.34", "123456789012.34")).toBe("0.00");
  });
});

describe("compararNetos", () => {
  const f = (idlegajo: string, nrolegajo: number, neto: string) => ({ idlegajo, nrolegajo, apellidoNombre: `L${nrolegajo}`, neto });
  const filas = compararNetos(
    [f("1", 1, "1000"), f("2", 2, "1300"), f("3", 3, "700"), f("5", 5, "900")],
    [f("1", 1, "1000"), f("2", 2, "1000"), f("3", 3, "1000"), f("4", 4, "800"), f("5", 5, "0")],
    "20"
  );
  const por = (n: number) => filas.find((x) => x.nrolegajo === n)!;
  it("sin cambios no alerta", () => expect(por(1).alerta).toBeNull());
  it("alerta si la variación supera el umbral, para arriba o para abajo", () => {
    expect(por(2)).toMatchObject({ variacion: "30.00", alerta: "VARIACION" });
    expect(por(3)).toMatchObject({ variacion: "-30.00", alerta: "VARIACION" });
  });
  it("exactamente en el umbral no alerta", () => {
    const x = compararNetos([f("1", 1, "1200")], [f("1", 1, "1000")], "20")[0];
    expect(x).toMatchObject({ variacion: "20.00", alerta: null });
  });
  it("marca los que desaparecen y los que no tienen base", () => {
    expect(por(4)).toMatchObject({ alerta: "NO_LIQUIDADO", netoActual: null });
    expect(por(5)).toMatchObject({ alerta: "SIN_ANTERIOR_NETO", variacion: null });
  });
  it("marca los nuevos y ordena por legajo", () => {
    expect(compararNetos([f("9", 9, "100")], [], "20")[0].alerta).toBe("NUEVO");
    expect(filas.map((x) => x.nrolegajo)).toEqual([1, 2, 3, 4, 5]);
  });
});
