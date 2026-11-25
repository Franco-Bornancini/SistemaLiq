import { describe, expect, it } from "vitest";
import { calcularLegajo } from "../calculo";
import { jsonCanonico } from "../canonico";
import { ErrorMotor } from "../errores";
import { aniosCompletos, mesesCompletos, agregarNovedades } from "../entradas";
import { armarSnapshot, hashReglas, resolverReglas, type DatosReglas } from "../reglas";
import { CONTEXTO_NORTE_OCTUBRE, DATOS_DEMO, REGLAS_NORTE_OCTUBRE } from "./fixtures-demo";

const clon = (): DatosReglas => JSON.parse(JSON.stringify(DATOS_DEMO));
const codigos = (r: ReturnType<typeof resolverReglas>) => r.conceptos.map((c) => c.codigo);

describe("resolverReglas: vigencias", () => {
  it("a 2026-10-31 toma los tramos nuevos", () => {
    const r = resolverReglas(DATOS_DEMO, CONTEXTO_NORTE_OCTUBRE);
    expect(codigos(r)).toEqual(["0010", "0020", "0030", "0100", "5010", "5900", "9010"]);
    expect(r.parametrosLegales["demo.alicuota_aporte_a"]).toBe("0.060000");
    expect(r.escala!.basico).toBe("1100000.00");
    expect(r.escala!.valores.valor_viatico).toBe("5500.000000");
  });
  it("coincide con las reglas armadas a mano", () => {
    expect(resolverReglas(DATOS_DEMO, CONTEXTO_NORTE_OCTUBRE)).toEqual(REGLAS_NORTE_OCTUBRE);
  });
  it("a 2026-06-30 vale el tramo viejo de la alícuota y de la escala", () => {
    const r = resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: "2026-06-30" });
    expect(r.parametrosLegales["demo.alicuota_aporte_a"]).toBe("0.050000");
    expect(r.escala!.basico).toBe("1000000.00");
  });
  it("los extremos de la vigencia son inclusive", () => {
    const f = (fecha: string) => resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: fecha });
    expect(f("2026-06-30").parametrosLegales["demo.alicuota_aporte_a"]).toBe("0.050000");
    expect(f("2026-07-01").parametrosLegales["demo.alicuota_aporte_a"]).toBe("0.060000");
    expect(f("2026-08-31").escala!.basico).toBe("1000000.00");
    expect(f("2026-09-01").escala!.basico).toBe("1100000.00");
  });
  it("el cálculo cambia con la fecha: aporte al 5 % con el básico viejo", () => {
    const reglas = resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: "2026-06-30" });
    const r = calcularLegajo({ anios_antiguedad: "0", dias_trabajados: "10" }, reglas);
    expect(r.items.find((i) => i.codigo === "0010")!.importe.toFixed()).toBe("1000000");
    // base = 1000000 + antigüedad 0 + presentismo 80000 = 1080000; aporte 5 % = 54000
    expect(r.items.find((i) => i.codigo === "5010")!.importe.toFixed()).toBe("54000");
    expect(r.items.find((i) => i.codigo === "0100")!.importe.toFixed()).toBe("50000");
  });
  it("sin versión vigente el concepto no aplica; sin escala vigente, escala null", () => {
    const antes = resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: "2025-12-31" });
    expect(antes.conceptos).toEqual([]);
    expect(antes.escala).toBeNull();
    expect(antes.parametrosLegales).toEqual({});
  });
  it("una versión nueva reemplaza a la anterior a partir de su fecha", () => {
    const d = clon();
    const c = d.conceptos.find((x) => x.codigo === "0010")!;
    c.versiones[0].vigenteHasta = "2026-09-30";
    c.versiones.push({ ...c.versiones[0], idconceptoversion: "201", vigenteDesde: "2026-10-01", vigenteHasta: null, formula: "basico_escala * 2" });
    expect(resolverReglas(d, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: "2026-09-30" }).conceptos[0].formula).toBe("basico_escala");
    const nueva = resolverReglas(d, CONTEXTO_NORTE_OCTUBRE).conceptos[0];
    expect(nueva.formula).toBe("basico_escala * 2");
    expect(nueva.idconceptoversion).toBe("201");
  });
  it("dos filas vigentes para la misma clave es un error", () => {
    const d = clon();
    d.parametrosLegales.push({ clave: "demo.tope_base_a", vigenteDesde: "2026-05-01", vigenteHasta: null, valor: "1" });
    const e = (() => { try { resolverReglas(d, CONTEXTO_NORTE_OCTUBRE); } catch (x) { return x as ErrorMotor; } })();
    expect(e?.codigo).toBe("REGLAS_AMBIGUAS");
  });
  it("rechaza una fecha mal escrita", () => {
    expect(() => resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: "31/10/2026" })).toThrow(/YYYY-MM-DD/);
  });
});

describe("resolverReglas: precedencia convenio / empresa", () => {
  it("empresa_conceptos con activo=false saca el concepto", () => {
    const d = clon();
    d.empresaConceptos.push({ idempresa: 1, idconcepto: "3", vigenteDesde: "2026-01-01", vigenteHasta: null, activo: false, formula: null, descripcion: null, parametros: [] });
    expect(codigos(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE))).not.toContain("0030");
    // vigencia: antes de la sobrescritura el concepto sigue
    d.empresaConceptos[0].vigenteDesde = "2026-11-01";
    expect(codigos(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE))).toContain("0030");
  });
  it("la sobrescritura de otra empresa no afecta", () => {
    const d = clon();
    d.empresaConceptos.push({ idempresa: 2, idconcepto: "3", vigenteDesde: "2026-01-01", vigenteHasta: null, activo: false, formula: null, descripcion: null, parametros: [] });
    expect(codigos(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE))).toContain("0030");
  });
  it("la empresa reemplaza la fórmula y pisa parámetros del convenio", () => {
    const d = clon();
    d.empresaConceptos.push({
      idempresa: 1, idconcepto: "2", vigenteDesde: "2026-01-01", vigenteHasta: null, activo: true,
      formula: "c0010 * param.porcentaje_antiguedad * anios_antiguedad * 2", descripcion: "Antigüedad (empresa)",
      parametros: [{ clave: "porcentaje_antiguedad", valor: "0.020000" }],
    });
    const c = resolverReglas(d, CONTEXTO_NORTE_OCTUBRE).conceptos.find((x) => x.codigo === "0020")!;
    expect(c.formula).toMatch(/\* 2$/);
    expect(c.parametros.porcentaje_antiguedad).toBe("0.020000");
    expect(c.descripcion).toBe("Antigüedad (empresa)");
    // 1100000 * 0.02 * 10 * 2
    const r = calcularLegajo({ anios_antiguedad: "10" }, resolverReglas(d, CONTEXTO_NORTE_OCTUBRE));
    expect(r.items.find((i) => i.codigo === "0020")!.importe.toFixed()).toBe("440000");
  });
  it("un concepto de alcance EMPRESA entra solo para su empresa", () => {
    const d = clon();
    d.conceptos.push({
      idconcepto: "50", alcance: "EMPRESA", idconvenio: null, idempresa: 1, codigo: "0500", activo: true,
      versiones: [{ idconceptoversion: "500", vigenteDesde: "2026-01-01", vigenteHasta: null, descripcion: "Premio", tipo: "REMUNERATIVO", formula: "1000", formulaCantidad: null, condicion: null, ordenCalculo: 50, imprimeRecibo: true, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [], dependencias: [] }],
    });
    expect(codigos(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE))).toContain("0500");
    expect(codigos(resolverReglas(d, { ...CONTEXTO_NORTE_OCTUBRE, idempresa: 2 }))).not.toContain("0500");
  });
  it("un concepto de sistema que el convenio no lista no entra; uno de otro convenio tampoco", () => {
    const d = clon();
    d.convenioConceptos = d.convenioConceptos.filter((x) => x.idconcepto !== "6");
    expect(codigos(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE))).not.toContain("5900");
    const otro = resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, idconvenio: 99 });
    expect(otro.conceptos).toEqual([]);
  });
  it("conceptos inactivos no entran", () => {
    const d = clon();
    d.conceptos.find((x) => x.codigo === "0100")!.activo = false;
    expect(codigos(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE))).not.toContain("0100");
  });
  it("si un concepto activo depende de uno desactivado, calcularLegajo lo dice", () => {
    const d = clon();
    d.empresaConceptos.push({ idempresa: 1, idconcepto: "2", vigenteDesde: "2026-01-01", vigenteHasta: null, activo: false, formula: null, descripcion: null, parametros: [] });
    const reglas = resolverReglas(d, CONTEXTO_NORTE_OCTUBRE);
    expect(() => calcularLegajo({}, reglas)).toThrow(/0020/);
  });
  it("el snapshot lleva solo los parámetros legales que se usan", () => {
    const d = clon();
    d.parametrosLegales.push({ clave: "demo.otro_no_usado", vigenteDesde: "2026-01-01", vigenteHasta: null, valor: "9" });
    expect(Object.keys(resolverReglas(d, CONTEXTO_NORTE_OCTUBRE).parametrosLegales).sort()).toEqual(["demo.alicuota_aporte_a", "demo.alicuota_contribucion_a", "demo.tope_base_a"]);
  });
});

describe("snapshot y hash", () => {
  const reglas = resolverReglas(DATOS_DEMO, CONTEXTO_NORTE_OCTUBRE);

  it("el hash es SHA-256 hex y no depende del orden de las claves", () => {
    const snap = armarSnapshot([reglas]);
    const h = hashReglas(snap);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    const invertido = JSON.parse(JSON.stringify(snap), (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v));
    expect(Object.keys(invertido)[0]).not.toBe(Object.keys(snap)[0]);
    expect(hashReglas(invertido)).toBe(h);
  });
  it("el JSON canónico ordena claves y no deja espacios", () => {
    expect(jsonCanonico({ b: 1, a: { d: "x", c: [2, { z: null, y: true }] }, u: undefined })).toBe('{"a":{"c":[2,{"y":true,"z":null}],"d":"x"},"b":1}');
  });
  it("rechaza floats en el snapshot (el dinero va como string)", () => {
    expect(() => jsonCanonico({ a: 0.1 })).toThrow(/string/);
  });
  it("cualquier cambio de regla cambia el hash; el mismo conjunto da el mismo", () => {
    const h = hashReglas(armarSnapshot([reglas]));
    expect(hashReglas(armarSnapshot([resolverReglas(DATOS_DEMO, CONTEXTO_NORTE_OCTUBRE)]))).toBe(h);
    const d = clon();
    d.parametrosLegales.find((p) => p.clave === "demo.alicuota_contribucion_a")!.valor = "0.110000";
    expect(hashReglas(armarSnapshot([resolverReglas(d, CONTEXTO_NORTE_OCTUBRE)]))).not.toBe(h);
    const d2 = clon();
    d2.conceptos[0].versiones[0].formula = "basico_escala + 1";
    expect(hashReglas(armarSnapshot([resolverReglas(d2, CONTEXTO_NORTE_OCTUBRE)]))).not.toBe(h);
  });
  it("armarSnapshot une legajos sin repetir conceptos ni escalas", () => {
    const snap = armarSnapshot([reglas, reglas, resolverReglas(DATOS_DEMO, CONTEXTO_NORTE_OCTUBRE)]);
    expect(snap.conceptos).toHaveLength(7);
    expect(snap.escalas).toHaveLength(1);
    expect(snap.conceptos.map((c) => c.codigo)).toEqual(["0010", "0020", "0030", "0100", "5010", "5900", "9010"]);
    expect(snap.esquema).toBe(1);
  });
  it("armarSnapshot rechaza fechas distintas y legales contradictorias", () => {
    const otra = resolverReglas(DATOS_DEMO, { ...CONTEXTO_NORTE_OCTUBRE, fechaReglas: "2026-06-30" });
    expect(() => armarSnapshot([reglas, otra])).toThrow(/fechas distintas/);
    expect(() => armarSnapshot([reglas, { ...reglas, parametrosLegales: { ...reglas.parametrosLegales, "demo.tope_base_a": "1" } }])).toThrow(/dos valores/);
    expect(() => armarSnapshot([])).toThrow();
  });
});

describe("entradas derivadas", () => {
  it("años y meses completos a una fecha", () => {
    expect(aniosCompletos("2015-03-01", "2026-10-31")).toBe(11);
    expect(aniosCompletos("2015-11-01", "2026-10-31")).toBe(10);
    expect(aniosCompletos("2015-10-31", "2026-10-31")).toBe(11);
    expect(aniosCompletos("2026-10-31", "2026-10-30")).toBe(0);
    expect(mesesCompletos("2026-01-31", "2026-02-28")).toBe(0);
    expect(mesesCompletos("2026-01-15", "2026-10-31")).toBe(9);
  });
  it("agregarNovedades suma por clave con Decimal", () => {
    expect(agregarNovedades([{ claveRegla: "adelantos", valor: "0.1" }, { claveRegla: "adelantos", valor: "0.2" }, { claveRegla: "dias_trabajados", valor: "5" }])).toEqual({ adelantos: "0.3", dias_trabajados: "5" });
  });
});
