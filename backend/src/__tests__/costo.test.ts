import { describe, expect, it } from "vitest";
import { armarCostoLegajo, claveDeObservaciones, grupoDeItem, sumarCostos, type ItemCosto } from "../liquidacion/costo";

// Datos congelados de la liquidación simulada del recibo de referencia (docs/liquidacion-comercio-diseno.md §1):
// Administrativo A, 10 años, diciembre 2026. Sin base de datos: importes literales del recibo.
const TOTALES = { totalRemunerativo: "1539252.00", totalNoRemunerativo: "119166.66", totalDescuentos: "306708.30", neto: "1351710.36", totalContribuciones: "493719.95" };

const item = (codigo: string, descripcion: string, tipo: string, importe: string, observaciones?: string): ItemCosto => ({ codigo, descripcion, tipo, importe, observaciones });
const ITEMS: ItemCosto[] = [
  // Aportes del trabajador (con etiqueta en el concepto)
  item("2001", "Jubilación", "APORTE", "169317.72", "Aporte de ley. costo:SIPA"),
  item("2002", "Ley 19.032", "APORTE", "46177.56", "costo:INSSJP"),
  item("2003", "Obra social OSECAC", "APORTE", "49752.56", "costo:OBRA_SOCIAL"),
  item("2004", "Aporte solidario Art. 100", "DESCUENTO", "33168.37", "costo:SINDICAL"),
  item("2005", "FAECyS Art. 100", "DESCUENTO", "8292.09", "costo:SINDICAL"),
  // Contribuciones del empleador
  item("3001", "SIPA", "CONTRIBUCION", "237498.49", "costo:SIPA"),
  item("3002", "FAL", "CONTRIBUCION", "38306.21", "costo:FAL"),
  item("3003", "Obra social", "CONTRIBUCION", "99505.12", "costo:OBRA_SOCIAL"),
  item("3004", "ART + FFEP", "CONTRIBUCION", "51762.56", "costo:ART"),
  item("3005", "Seguro de Vida Obligatorio", "CONTRIBUCION", "424.62", "costo:SCVO"),
  item("3006", "INACAP", "CONTRIBUCION", "6391.11", "costo:OTROS_CCT"),
  item("3007", "Contribución OSECAC", "CONTRIBUCION", "28000.00", "costo:OBRA_SOCIAL"),
  item("3008", "Seguro de Retiro La Estrella", "CONTRIBUCION", "24628.03"), // sin etiqueta: cae en "otros del convenio"
  item("3009", "Seguro de Vida CCT 130/75", "CONTRIBUCION", "7203.81"),
  // No se agrupan (no son carga): no deben alterar nada
  item("1001", "Sueldo básico", "REMUNERATIVO", "1291680.00"),
  item("9000", "Informativo", "INFORMATIVO", "123.00"),
];

const g = (c: ReturnType<typeof armarCostoLegajo>, clave: string) => c.grupos.find((x) => x.clave === clave);

describe("costo laboral del recibo de referencia", () => {
  const c = armarCostoLegajo(TOTALES, ITEMS);

  it("composición: remunerativo, no remunerativo, bruto, descuentos y neto", () => {
    expect(c).toMatchObject({ remunerativo: "1539252", noRemunerativo: "119166.66", bruto: "1658418.66", descuentos: "306708.3", neto: "1351710.36" });
  });
  it("costo total del empleador = bruto + contribuciones", () => {
    expect(c.contribuciones).toBe("493719.95");
    expect(c.costoTotal).toBe("2152138.61");
  });
  it("los ítems cierran con los totales congelados", () => {
    expect(c.diferencias).toEqual({ descuentos: "0", contribuciones: "0" });
  });
  it("agrupa por la etiqueta del concepto", () => {
    expect(g(c, "SIPA")).toMatchObject({ trabajador: "169317.72", empleador: "237498.49", total: "406816.21" });
    expect(g(c, "SINDICAL")).toMatchObject({ trabajador: "41460.46", empleador: "0" });
    expect(g(c, "OBRA_SOCIAL")).toMatchObject({ trabajador: "49752.56", empleador: "127505.12" });
    expect(g(c, "INSSJP")).toMatchObject({ trabajador: "46177.56", empleador: "0" });
    expect(g(c, "ART")).toMatchObject({ empleador: "51762.56" });
    expect(g(c, "FAL")).toMatchObject({ empleador: "38306.21" });
    expect(g(c, "SCVO")).toMatchObject({ empleador: "424.62" });
  });
  it("sin etiqueta ni mapa, una contribución cae en 'otros del convenio' y nada queda fuera del total", () => {
    expect(g(c, "OTROS_CCT")).toMatchObject({ empleador: "38222.95" }); // 6.391,11 + 24.628,03 + 7.203,81
    const empleador = c.grupos.reduce((s, x) => s + Number(x.empleador), 0);
    expect(empleador.toFixed(2)).toBe("493719.95");
    expect(c.grupos.some((x) => x.clave === "OTROS_TRABAJADOR")).toBe(false);
  });
  it("ignora haberes e informativos", () => {
    expect(c.detalle.map((d) => d.codigo)).not.toContain("1001");
    expect(c.detalle.map((d) => d.codigo)).not.toContain("9000");
    expect(c.detalle).toHaveLength(14);
  });
});

describe("clasificación de un concepto nuevo", () => {
  it("la etiqueta de observaciones manda sobre el mapa", () => {
    expect(grupoDeItem({ codigo: "X", tipo: "CONTRIBUCION", observaciones: "costo:ART" }, { X: "FAL" })).toBe("ART");
  });
  it("el mapa configurable clasifica por código si no hay etiqueta", () => {
    expect(grupoDeItem({ codigo: "X", tipo: "CONTRIBUCION", observaciones: null }, { X: "fal" })).toBe("FAL");
  });
  it("una etiqueta inexistente se ignora", () => {
    expect(claveDeObservaciones("costo:INVENTADO")).toBeNull();
    expect(grupoDeItem({ codigo: "X", tipo: "APORTE", observaciones: "costo:INVENTADO" })).toBe("OTROS_TRABAJADOR");
  });
  it("reconoce la etiqueta entre otro texto, sin distinguir mayúsculas", () => {
    expect(claveDeObservaciones("Fijo del CCT [costo:scvo] revisar")).toBe("SCVO");
  });
});

describe("costo de una liquidación (suma de legajos)", () => {
  it("suma legajos y grupos con decimales exactos", () => {
    const a = armarCostoLegajo(TOTALES, ITEMS);
    const t = sumarCostos([a, a]);
    expect(t).toMatchObject({ bruto: "3316837.32", contribuciones: "987439.9", costoTotal: "4304277.22", neto: "2703420.72" });
    expect(t.grupos.find((x) => x.clave === "FAL")).toMatchObject({ empleador: "76612.42" });
  });
  it("sin legajos da ceros", () => {
    expect(sumarCostos([])).toMatchObject({ bruto: "0", costoTotal: "0", grupos: [] });
  });
});
