import { describe, expect, it } from "vitest";
import { calcularLegajo } from "../calculo";
import { ejecutarCasoReferencia, ejecutarCasosReferencia, entradasDeCaso, type CasoReferenciaDatos } from "../casos";
import { resolverReglas } from "../reglas";
import { CASOS_REFERENCIA, CONTEXTO_NORTE_OCTUBRE, DATOS_DEMO } from "./fixtures-demo";

describe("runner de casos de referencia", () => {
  for (const caso of CASOS_REFERENCIA) {
    it(`${caso.nmcaso}`, () => {
      const r = ejecutarCasoReferencia(caso);
      expect(r.diferencias).toEqual([]);
      expect(r.ok).toBe(true);
    });
  }

  it("todos los casos juntos", () => {
    const rs = ejecutarCasosReferencia(CASOS_REFERENCIA);
    expect(rs.filter((r) => !r.ok)).toEqual([]);
    expect(rs).toHaveLength(3);
  });

  it("reproduce exactamente la liquidación demo de Transporte Norte (legajo 1)", () => {
    const caso = CASOS_REFERENCIA[0];
    expect(entradasDeCaso(caso)).toEqual({ anios_antiguedad: "11", meses_antiguedad: "139", dias_trabajados: "22" });
    const r = calcularLegajo(entradasDeCaso(caso), resolverReglas(DATOS_DEMO, CONTEXTO_NORTE_OCTUBRE));
    const por = Object.fromEntries(r.items.map((i) => [i.codigo, i.importe.toFixed(2)]));
    expect(por).toEqual({ "0010": "1100000.00", "0020": "121000.00", "0030": "97680.00", "0100": "121000.00", "5010": "79120.80", "9010": "131868.00" });
    expect(r.totales.remunerativo.toFixed(2)).toBe("1318680.00");
    expect(r.totales.noRemunerativo.toFixed(2)).toBe("121000.00");
    expect(r.totales.descuentos.toFixed(2)).toBe("79120.80");
    expect(r.totales.contribuciones.toFixed(2)).toBe("131868.00");
    expect(r.totales.neto.toFixed(2)).toBe("1360559.20");
    // las 7 bases del demo valen la remuneración
    expect(r.bases.filter((b) => b.importe.toFixed(2) === "1318680.00").map((b) => b.codigo)).toEqual(["ART", "CONTRIBUCIONES", "INSSJP", "JUBILACION", "OBRA_SOCIAL", "SAC", "SINDICAL"]);
    // trazabilidad del ítem de aporte
    const aporte = r.items.find((i) => i.codigo === "5010")!;
    expect(aporte.entradas).toEqual({ "base.JUBILACION": "1318680", "legal.demo.tope_base_a": "5000000", "legal.demo.alicuota_aporte_a": "0.06" });
    expect(aporte.base!.toFixed()).toBe("1318680");
    expect(aporte.idconceptoversion).toBe("105");
  });

  it("el legajo 2 no tiene presentismo y el 3 tiene el ítem de adelantos", () => {
    const r2 = ejecutarCasoReferencia(CASOS_REFERENCIA[1]).resultado!;
    expect(r2.items.some((i) => i.codigo === "0030")).toBe(false);
    expect(r2.omitidos).toEqual([{ codigo: "0030", motivo: "CONDICION_FALSA" }, { codigo: "5900", motivo: "IMPORTE_CERO" }]);
    const r3 = ejecutarCasoReferencia(CASOS_REFERENCIA[2]).resultado!;
    expect(r3.totales.descuentos.toFixed(2)).toBe("127695.20");
  });

  it("informa las diferencias cuando algo no coincide", () => {
    const mal: CasoReferenciaDatos = {
      ...CASOS_REFERENCIA[0],
      netoEsperado: "1360559.21",
      itemsEsperados: [{ codigo: "0010", importe: "1100000.01" }, { codigo: "7777", importe: "1" }],
    };
    const r = ejecutarCasoReferencia(mal);
    expect(r.ok).toBe(false);
    expect(r.diferencias.join("\n")).toMatch(/neto: esperado 1360559.21, calculado 1360559.2/);
    expect(r.diferencias.join("\n")).toMatch(/ítem 0010: esperado 1100000.01/);
    expect(r.diferencias.join("\n")).toMatch(/ítem 7777.*no lo generó/);
    expect(r.diferencias.join("\n")).toMatch(/ítem 0020.*no estaba en lo esperado/);
  });

  it("la tolerancia absorbe diferencias chicas", () => {
    const r = ejecutarCasoReferencia({ ...CASOS_REFERENCIA[0], netoEsperado: "1360559.21", itemsEsperados: undefined, tolerancia: "0.01" });
    expect(r.ok).toBe(true);
  });

  it("un error del motor se reporta como diferencia, no se propaga", () => {
    const r = ejecutarCasoReferencia({ ...CASOS_REFERENCIA[0], entrada: { novedades: [] } });
    expect(r.ok).toBe(false);
    expect(r.diferencias[0]).toMatch(/el motor falló.*anios_antiguedad/);
  });
});
