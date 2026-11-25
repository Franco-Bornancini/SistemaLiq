import { describe, expect, it } from "vitest";
import { validarValores } from "../services/novedades.service";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const octubre = { fechaDesde: d("2026-10-01"), fechaHasta: d("2026-10-31") };
const activo = { fechaIngreso: d("2020-01-01"), fechaEgreso: null };
const DIAS = { nmtiponovedad: "Días trabajados", unidad: "DIAS" as const, requiereRango: false };
const HORAS = { nmtiponovedad: "Horas extra", unidad: "HORAS" as const, requiereRango: false };
const IMPORTE = { nmtiponovedad: "Adelanto", unidad: "IMPORTE" as const, requiereRango: false };
const LICENCIA = { nmtiponovedad: "Licencia", unidad: "DIAS" as const, requiereRango: true };

const falla = (fn: () => unknown, texto: RegExp) => expect(fn).toThrowError(texto);

describe("validarValores", () => {
  it("acepta una cantidad entera, decimal y un importe", () => {
    expect(validarValores(DIAS, activo, { cantidad: "22" }, octubre)).toEqual({ cantidad: "22", importe: null });
    expect(validarValores(HORAS, activo, { cantidad: "4.5" }, octubre).cantidad).toBe("4.5");
    expect(validarValores(HORAS, activo, { cantidad: "4.1234" }, octubre).cantidad).toBe("4.1234");
    expect(validarValores(IMPORTE, activo, { importe: "50000.50" }, octubre)).toEqual({ cantidad: null, importe: "50000.50" });
    expect(validarValores(IMPORTE, activo, { importe: "1" }, octubre).importe).toBe("1");
  });
  it("rechaza demasiados decimales, signo y texto", () => {
    falla(() => validarValores(HORAS, activo, { cantidad: "4.12345" }, octubre), /Cantidad inválida/);
    falla(() => validarValores(IMPORTE, activo, { importe: "10.555" }, octubre), /Importe inválido/);
    falla(() => validarValores(DIAS, activo, { cantidad: "-3" }, octubre), /Cantidad inválida/);
    falla(() => validarValores(DIAS, activo, { cantidad: "abc" }, octubre), /Cantidad inválida/);
    falla(() => validarValores(DIAS, activo, { cantidad: "1,5" }, octubre), /Cantidad inválida/);
  });
  it("exige el valor que corresponde a la unidad del tipo", () => {
    falla(() => validarValores(DIAS, activo, {}, octubre), /se carga por cantidad/);
    falla(() => validarValores(DIAS, activo, { cantidad: "5", importe: "10" }, octubre), /no lleva importe/);
    falla(() => validarValores(IMPORTE, activo, {}, octubre), /se carga por importe/);
    falla(() => validarValores(IMPORTE, activo, { cantidad: "3" }, octubre), /se carga por importe/);
    falla(() => validarValores(IMPORTE, activo, { cantidad: "3", importe: "10" }, octubre), /no lleva cantidad/);
    falla(() => validarValores(DIAS, activo, { cantidad: "0" }, octubre), /mayor que cero/);
  });
  it("acota los días y las horas al período", () => {
    expect(validarValores(DIAS, activo, { cantidad: "31" }, octubre).cantidad).toBe("31");
    falla(() => validarValores(DIAS, activo, { cantidad: "32" }, octubre), /más de 31 días/);
    falla(() => validarValores(DIAS, activo, { cantidad: "29.5" }, { fechaDesde: d("2026-02-01"), fechaHasta: d("2026-02-28") }), /más de 28 días/);
    falla(() => validarValores(HORAS, activo, { cantidad: "745" }, octubre), /exceden/);
  });
  it("una PENDIENTE puede estar incompleta, una CARGADA no", () => {
    expect(validarValores(DIAS, activo, { estado: "PENDIENTE" }, octubre)).toEqual({ cantidad: null, importe: null });
    falla(() => validarValores(DIAS, activo, { estado: "CARGADA" }, octubre), /se carga por cantidad/);
    // Pero un valor mal formado se rechaza igual, esté o no completa.
    falla(() => validarValores(DIAS, activo, { cantidad: "x", estado: "PENDIENTE" }, octubre), /Cantidad inválida/);
  });
  it("los tipos con rango exigen fechas dentro del período", () => {
    falla(() => validarValores(LICENCIA, activo, { cantidad: "3" }, octubre), /requiere fecha desde y hasta/);
    expect(validarValores(LICENCIA, activo, { cantidad: "3", fechaDesde: d("2026-10-05"), fechaHasta: d("2026-10-07") }, octubre).cantidad).toBe("3");
    falla(() => validarValores(LICENCIA, activo, { cantidad: "3", fechaDesde: d("2026-09-30"), fechaHasta: d("2026-10-02") }, octubre), /fuera del período/);
    falla(() => validarValores(LICENCIA, activo, { cantidad: "3", fechaDesde: d("2026-10-09"), fechaHasta: d("2026-10-05") }, octubre), /no puede ser anterior/);
  });
  it("el legajo tiene que estar vigente en el período", () => {
    falla(() => validarValores(DIAS, { fechaIngreso: d("2026-11-05"), fechaEgreso: null }, { cantidad: "5" }, octubre), /ingresó después/);
    falla(() => validarValores(DIAS, { fechaIngreso: d("2020-01-01"), fechaEgreso: d("2026-09-30") }, { cantidad: "5" }, octubre), /egresado antes/);
    // Ingresó o egresó dentro del período: sí se puede cargar.
    expect(validarValores(DIAS, { fechaIngreso: d("2026-10-15"), fechaEgreso: null }, { cantidad: "5" }, octubre).cantidad).toBe("5");
    expect(validarValores(DIAS, { fechaIngreso: d("2020-01-01"), fechaEgreso: d("2026-10-10") }, { cantidad: "9" }, octubre).cantidad).toBe("9");
  });
});
