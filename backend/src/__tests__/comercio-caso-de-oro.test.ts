// T5: caso de oro de Comercio (CCT 130/75) e integración, sin base de datos.
//
// Las reglas NO están copiadas: se arman a partir de las MISMAS definiciones que usan los scripts de carga
// (scripts/cargar-convenio-comercio.ts y scripts/cargar-sistema-legal.ts: CONCEPTOS y PARAMETROS_LEGALES),
// se pasan por resolverReglas (la misma función que usa la liquidación real) y se calculan con calcularLegajo.
// Si alguien cambia una fórmula, un parámetro o las bases en un script, este test lo ve.
//
// Los importes esperados están escritos literalmente. Los del recibo de referencia salen de
// docs/liquidacion-comercio-diseno.md (sección 1: Administrativo A, 10 años, 48 hs, diciembre 2026).
// Los de las variantes los calculé aparte, a mano, con la cuenta explicada en cada comentario
// (cada concepto se redondea a 2 decimales, mitad hacia arriba, y recién después se suma).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { calcularLegajo, entradasDeCaso, resolverReglas, type CasoReferenciaDatos, type DatosReglas, type ResultadoLegajo } from "../motor";
import { armarCostoLegajo, type ItemCosto } from "../liquidacion/costo";
import { mensajeErrorLegajo } from "../liquidacion/mensajes";
import { CONCEPTOS_COMERCIO } from "../plantillas/comercioConvenio";
import { CONCEPTOS_SISTEMA, PARAMETROS_LEGALES } from "../plantillas/comercioLegal";
import type { DefConcepto } from "../plantillas/tipos";

const convenioComercio = { CONCEPTOS: CONCEPTOS_COMERCIO };
const sistemaLegal = { CONCEPTOS: CONCEPTOS_SISTEMA, PARAMETROS_LEGALES };
const DESDE_TXT = "2026-12-01"; // misma fecha que scripts/carga-comun.ts

// ---------------------------------------------------------------------------
// Armado de los datos como los dejarían los scripts (con --aplicar) y resolución de reglas
// ---------------------------------------------------------------------------

const CONV = 130;
const EMP = 1;
const FECHA = "2026-12-31";
const DEFS: DefConcepto[] = [...convenioComercio.CONCEPTOS, ...sistemaLegal.CONCEPTOS];

/** Escala de diciembre 2026 por categoría (básico mensual, 48 hs). Ver la comprobación contra el script más abajo. */
const BASICO: Record<string, number> = { "ADM-A": 1291680, "VEN-D": 1351804, "MAE-A": 1278222, "CAJ-C": 1310526 };
const IDCAT: Record<string, number> = { "ADM-A": 1, "VEN-D": 2, "MAE-A": 3, "CAJ-C": 4 };

function datos(): DatosReglas {
  return {
    conceptos: DEFS.map((d, i) => ({
      idconcepto: String(i + 1),
      // Como en los scripts: los del convenio son del convenio; los de ley (6xxx) son SISTEMA y se aplican al convenio.
      alcance: convenioComercio.CONCEPTOS.includes(d) ? "CONVENIO" : "SISTEMA",
      idconvenio: convenioComercio.CONCEPTOS.includes(d) ? CONV : null,
      idempresa: null,
      codigo: d.codigo,
      activo: d.activo,
      versiones: [{
        idconceptoversion: `v${i + 1}`, vigenteDesde: DESDE_TXT, vigenteHasta: null, descripcion: d.nombre, tipo: d.tipo, formula: d.formula,
        formulaCantidad: d.formulaCantidad ?? null, condicion: d.condicion ?? null, ordenCalculo: d.orden,
        imprimeRecibo: d.imprime ?? d.tipo !== "CONTRIBUCION", modoRedondeo: "MATEMATICO" as const, decimalesRedondeo: 2,
        bases: d.bases.map((base) => ({ base, signo: 1 })), dependencias: [],
      }],
    })),
    convenioConceptos: DEFS.map((d, i) => ({
      idconvenio: CONV, idconcepto: String(i + 1), vigenteDesde: DESDE_TXT, vigenteHasta: null,
      parametros: d.parametros.map((p) => ({ clave: p.clave, valor: p.valorNumerico })),
    })),
    empresaConceptos: [],
    parametrosLegales: sistemaLegal.PARAMETROS_LEGALES.map((p) => ({ clave: p.clave, vigenteDesde: DESDE_TXT, vigenteHasta: null, valor: p.valor })),
    escalas: Object.entries(BASICO).map(([cat, basico]) => ({ idcategoria: IDCAT[cat], vigenteDesde: DESDE_TXT, vigenteHasta: null, basico: String(basico), valores: [] })),
  };
}

interface Legajo {
  categoria?: string;
  ingreso?: string;
  egreso?: string;
  /** null = la condición del legajo no tiene horas semanales cargadas. */
  horas?: string | null;
  ausencias?: string;
}

function liquidar(l: Legajo = {}): ResultadoLegajo {
  const reglas = resolverReglas(datos(), { fechaReglas: FECHA, idempresa: EMP, idconvenio: CONV, idcategoria: IDCAT[l.categoria ?? "ADM-A"] });
  const caso: CasoReferenciaDatos = {
    nmcaso: "t5", fechaReglas: FECHA, netoEsperado: "0", reglas,
    entrada: {
      fechaIngreso: l.ingreso ?? "2016-12-01", // hace exactamente 10 años a diciembre 2026
      fechaEgreso: l.egreso,
      derivarDias: true,
      novedades: l.ausencias ? [{ claveRegla: "ausencias_injustificadas", valor: l.ausencias }] : [],
      entradas: l.horas === null ? {} : { horas_semanales: l.horas ?? "48" },
    },
  };
  return calcularLegajo(entradasDeCaso(caso), reglas);
}

/** Importes por código, en texto con 2 decimales. */
function importes(r: ResultadoLegajo): Record<string, string> {
  return Object.fromEntries(r.items.map((i) => [i.codigo, i.importe.toFixed(2)]));
}
function totales(r: ResultadoLegajo) {
  const rem = r.totales.remunerativo, nr = r.totales.noRemunerativo;
  return {
    remunerativo: rem.toFixed(2), noRemunerativo: nr.toFixed(2), bruto: rem.plus(nr).toFixed(2),
    descuentos: r.totales.descuentos.toFixed(2), neto: r.totales.neto.toFixed(2), contribuciones: r.totales.contribuciones.toFixed(2),
    costoTotal: rem.plus(nr).plus(r.totales.contribuciones).toFixed(2),
  };
}
/** Compara solo los códigos pedidos (el resto del legajo se ve en otros tests). */
function soloEstos(r: ResultadoLegajo, codigos: string[]): Record<string, string> {
  const t = importes(r);
  return Object.fromEntries(codigos.map((c) => [c, t[c] ?? "(no generado)"]));
}
function itemsDeCosto(r: ResultadoLegajo): ItemCosto[] {
  const obs = new Map(DEFS.map((d) => [d.codigo, d.observaciones]));
  return r.items.map((i) => ({ codigo: i.codigo, descripcion: i.descripcion, tipo: i.tipo, importe: i.importe.toFixed(2), observaciones: obs.get(i.codigo) }));
}
function costoDe(r: ResultadoLegajo) {
  const t = r.totales;
  return armarCostoLegajo(
    { totalRemunerativo: t.remunerativo.toFixed(2), totalNoRemunerativo: t.noRemunerativo.toFixed(2), totalDescuentos: t.descuentos.toFixed(2), neto: t.neto.toFixed(2), totalContribuciones: t.contribuciones.toFixed(2) },
    itemsDeCosto(r),
  );
}

// ---------------------------------------------------------------------------
// Control de que las definiciones de los scripts son las que este test supone
// ---------------------------------------------------------------------------

describe("las reglas salen de los scripts de carga", () => {
  it("los conceptos de convenio y de sistema no repiten código y los 4 que no se aplican están inactivos", () => {
    const codigos = DEFS.map((d) => d.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    const inactivos = DEFS.filter((d) => !d.activo).map((d) => d.codigo).sort();
    expect(inactivos).toEqual(["1100", "1110", "1111", "1120", "1121", "1130", "1131"]); // adicionales del CCT
  });
  it("el recibo de referencia usa 21 conceptos activos y los adicionales inactivos no entran a las reglas", () => {
    const reglas = resolverReglas(datos(), { fechaReglas: FECHA, idempresa: EMP, idconvenio: CONV, idcategoria: IDCAT["ADM-A"] });
    expect(reglas.conceptos.map((c) => c.codigo)).toEqual([
      "1001", "1010", "1020", "1003", "1011", "1021", "1002", "1012", "1022", // haberes (orden 10..56)
      "2010", "2020", "2021", // aportes del sindicato y de la obra social (600..611)
      "6010", "6020", // aportes de ley (700, 710)
      "3010", "3011", "3012", "3013", // contribuciones del CCT (910..913)
      "6110", "6120", "6130", "6140", "6150", // contribuciones de ley (920..924)
    ]);
    expect(reglas.parametrosLegales["detraccion_sipa"]).toBe("7003.68");
  });
  it("la escala que usa este test para cada categoría es la que está en el script", () => {
    // RAMAS no se exporta desde el script: se lee el texto para no tener una copia que se desactualice sin avisar.
    const fuente = readFileSync(join(__dirname, "../../scripts/cargar-convenio-comercio.ts"), "utf8");
    for (const [cat, basico] of Object.entries(BASICO)) {
      const letra = cat.split("-")[1];
      expect(fuente, `básico de ${cat} en el script`).toMatch(new RegExp(`\\["${letra}", ${basico}, ${basico + 100000}\\]`));
    }
  });
});

// ---------------------------------------------------------------------------
// Caso de oro: recibo de referencia, línea por línea
// ---------------------------------------------------------------------------

describe("caso de oro: Administrativo A, 10 años, 48 hs, sin ausencias, diciembre 2026", () => {
  const r = liquidar();

  it("derivó los días y la antigüedad como el recibo (30 días, 10 años)", () => {
    const e = entradasDeCaso({ nmcaso: "x", fechaReglas: FECHA, netoEsperado: "0", reglas: r as never, entrada: { fechaIngreso: "2016-12-01", derivarDias: true } });
    expect(e).toMatchObject({ dias_liquidados: "30", anios_antiguedad: "10" });
  });

  it("totales: remunerativo, no remunerativo, bruto, descuentos, neto, contribuciones y costo total", () => {
    expect(totales(r)).toEqual({
      remunerativo: "1539252.00", noRemunerativo: "119166.66", bruto: "1658418.66",
      descuentos: "306708.30", neto: "1351710.36", contribuciones: "493719.95", costoTotal: "2152138.61",
    });
  });

  it("haberes remunerativos y no remunerativos, línea por línea", () => {
    expect(soloEstos(r, ["1001", "1010", "1020", "1003", "1011", "1021", "1002", "1012", "1022"])).toEqual({
      "1001": "1291680.00", // 30 días × 43.056
      "1010": "129168.00", // 1 % × 10 × básico
      "1020": "118404.00", // 1/12 × (1.291.680 + 129.168)
      "1003": "20000.00", // Recomposición
      "1011": "2000.00",
      "1021": "1833.33", // 22.000 / 12 = 1.833,333…
      "1002": "80000.00", // Incremento
      "1012": "8000.00",
      "1022": "7333.33", // 88.000 / 12 = 7.333,333…
    });
  });

  it("descuentos del trabajador, línea por línea (jubilación e INSSJP sobre el remunerativo; el resto sobre el bruto)", () => {
    expect(soloEstos(r, ["6010", "6020", "2010", "2020", "2021"])).toEqual({
      "6010": "169317.72", // 11 % × 1.539.252,00
      "6020": "46177.56", // 3 % × 1.539.252,00
      "2010": "49752.56", // 3 % × 1.658.418,66
      "2020": "33168.37", // 2 % × 1.658.418,66 = 33.168,3732
      "2021": "8292.09", // 0,5 % × 1.658.418,66 = 8.292,0933
    });
  });

  it("las bases: las sumas no remunerativas no integran JUBILACION ni INSSJP", () => {
    const b = Object.fromEntries(r.bases.map((x) => [x.codigo, x.importe.toFixed(2)]));
    expect(b["JUBILACION"]).toBe("1539252.00");
    expect(b["INSSJP"]).toBe("1539252.00");
    expect(b["OBRA_SOCIAL"]).toBe("1658418.66");
    expect(b["SINDICAL"]).toBe("1658418.66");
    expect(b["ART"]).toBe("1658418.66");
  });

  it("contribuciones del empleador, una por una", () => {
    expect(soloEstos(r, ["6110", "6120", "6130", "6140", "6150", "3010", "3011", "3012", "3013"])).toEqual({
      "6110": "237498.49", // SIPA: 15,5 % × (1.539.252,00 − 7.003,68) = 15,5 % × 1.532.248,32
      "6120": "38306.21", // FAL: 2,5 % × 1.532.248,32
      "6130": "99505.12", // obra social: 6 % × 1.658.418,66
      "6140": "51762.56", // ART + FFEP: 3 % × 1.658.418,66 (49.752,56) + suma fija 2.010,00
      "6150": "424.62", // SCVO
      "3010": "6391.11", // INACAP
      "3011": "28000.00", // contribución OSECAC
      "3012": "24628.03", // Seguro de Retiro: 1,6 % × 1.539.252,00 = 24.628,032
      "3013": "7203.81", // Seguro de Vida CCT
    });
  });

  it("el recibo no trae ningún otro concepto (ni de más ni de menos)", () => {
    expect(Object.keys(importes(r)).sort()).toEqual([
      "1001", "1002", "1003", "1010", "1011", "1012", "1020", "1021", "1022", "2010", "2020", "2021",
      "3010", "3011", "3012", "3013", "6010", "6020", "6110", "6120", "6130", "6140", "6150",
    ]);
    expect(r.omitidos).toEqual([]);
  });

  it("costo laboral (costo.ts): composición y costo total = bruto + contribuciones", () => {
    const c = costoDe(r);
    expect(c).toMatchObject({
      remunerativo: "1539252", noRemunerativo: "119166.66", bruto: "1658418.66", descuentos: "306708.3", neto: "1351710.36",
      contribuciones: "493719.95", costoTotal: "2152138.61",
    });
    expect(c.diferencias).toEqual({ descuentos: "0", contribuciones: "0" });
  });

  it("apertura del costo por grupo: SIPA, FAL, obra social, ART, SCVO, sindical, INSSJP y otros del CCT", () => {
    const g = Object.fromEntries(costoDe(r).grupos.map((x) => [x.clave, [x.trabajador, x.empleador, x.total]]));
    expect(g).toEqual({
      SIPA: ["169317.72", "237498.49", "406816.21"], // jubilación del trabajador + contribución SIPA
      SINDICAL: ["41460.46", "0", "41460.46"], // Art. 100: 33.168,37 + 8.292,09
      OBRA_SOCIAL: ["49752.56", "127505.12", "177257.68"], // OSECAC 3 % + (6 % = 99.505,12 + fija OSECAC 28.000)
      INSSJP: ["46177.56", "0", "46177.56"], // Ley 19.032
      ART: ["0", "51762.56", "51762.56"],
      FAL: ["0", "38306.21", "38306.21"],
      SCVO: ["0", "424.62", "424.62"],
      OTROS_CCT: ["0", "38222.95", "38222.95"], // INACAP 6.391,11 + Retiro 24.628,03 + Seguro de Vida 7.203,81
    });
  });
});

// ---------------------------------------------------------------------------
// Variantes: cada una con la cuenta hecha a mano
// ---------------------------------------------------------------------------

describe("otra categoría y otra rama: Vendedores D, 5 años", () => {
  // Básico VEN-D = 1.351.804. Antigüedad 5 % = 67.590,20. Presentismo = (1.351.804 + 67.590,20) / 12 = 1.419.394,20 / 12 = 118.282,85.
  // NR: Recomposición 20.000 + 1.000 (5 %) + 21.000/12 = 1.750,00; Incremento 80.000 + 4.000 + 84.000/12 = 7.000,00.
  // Remunerativo 1.537.677,05; NR 113.750,00; bruto 1.651.427,05.
  const r = liquidar({ categoria: "VEN-D", ingreso: "2021-12-01" });
  it("haberes y totales", () => {
    expect(soloEstos(r, ["1001", "1010", "1020", "1003", "1011", "1021", "1002", "1012", "1022"])).toEqual({
      "1001": "1351804.00", "1010": "67590.20", "1020": "118282.85", "1003": "20000.00", "1011": "1000.00", "1021": "1750.00",
      "1002": "80000.00", "1012": "4000.00", "1022": "7000.00",
    });
    expect(totales(r)).toEqual({
      remunerativo: "1537677.05", noRemunerativo: "113750.00", bruto: "1651427.05",
      // 169.144,4755→169.144,48 + 46.130,3115→46.130,31 + 49.542,8115→49.542,81 + 33.028,541→33.028,54 + 8.257,13525→8.257,14
      descuentos: "306103.28", neto: "1345323.77",
      // SIPA 15,5 % × 1.530.673,37 = 237.254,37235→237.254,37; FAL 2,5 % = 38.266,83425→38.266,83; OS 6 % = 99.085,623→99.085,62;
      // ART 49.542,8115 + 2.010 = 51.552,8115→51.552,81; SCVO 424,62; INACAP 6.391,11; OSECAC 28.000; Retiro 1,6 % × 1.537.677,05 = 24.602,8328→24.602,83; Vida 7.203,81
      contribuciones: "492782.00", costoTotal: "2144209.05",
    });
    expect(soloEstos(r, ["6010", "6110", "6120", "6130", "6140", "3012"])).toEqual({
      "6010": "169144.48", "6110": "237254.37", "6120": "38266.83", "6130": "99085.62", "6140": "51552.81", "3012": "24602.83",
    });
  });
});

describe("antigüedad en los extremos", () => {
  it("0 años: no hay ítem de antigüedad (importe cero, se omite) y el presentismo es 1/12 del básico", () => {
    // Ingreso 2026-12-01 → 0 años. Básico 1.291.680; presentismo 1.291.680/12 = 107.640,00. NR: 20.000 y 80.000 sin antigüedad,
    // presentismo 20.000/12 = 1.666,67 y 80.000/12 = 6.666,67. Remunerativo 1.399.320; NR 108.333,34; bruto 1.507.653,34.
    const r = liquidar({ ingreso: "2026-12-01" });
    expect(importes(r)["1010"]).toBeUndefined();
    expect(importes(r)["1011"]).toBeUndefined();
    expect(importes(r)["1012"]).toBeUndefined();
    expect(r.omitidos).toEqual(expect.arrayContaining([{ codigo: "1010", motivo: "IMPORTE_CERO" }]));
    expect(soloEstos(r, ["1001", "1020", "1021", "1022"])).toEqual({ "1001": "1291680.00", "1020": "107640.00", "1021": "1666.67", "1022": "6666.67" });
    expect(totales(r)).toEqual({
      remunerativo: "1399320.00", noRemunerativo: "108333.34", bruto: "1507653.34",
      // 11 % × 1.399.320 = 153.925,20; 3 % = 41.979,60; 3 % × 1.507.653,34 = 45.229,6002→45.229,60; 2 % = 30.153,0668→30.153,07; 0,5 % = 7.538,2667→7.538,27
      descuentos: "278825.74", neto: "1228827.60",
      // SIPA 15,5 % × 1.392.316,32 = 215.809,0296→215.809,03; FAL 34.807,908→34.807,91; OS 90.459,2004→90.459,20; ART 45.229,6002+2.010 = 47.239,60;
      // Retiro 1,6 % × 1.399.320 = 22.389,12; fijas 424,62 + 6.391,11 + 28.000 + 7.203,81
      contribuciones: "452724.40", costoTotal: "1960377.74",
    });
    expect(soloEstos(r, ["6110", "6120", "6130", "6140", "3012"])).toEqual({ "6110": "215809.03", "6120": "34807.91", "6130": "90459.20", "6140": "47239.60", "3012": "22389.12" });
  });

  it("25 años: 25 % de antigüedad sobre el básico y sobre cada suma no remunerativa", () => {
    // Ingreso 2001-12-01 → 25 años. Antigüedad 25 % × 1.291.680 = 322.920,00; presentismo (1.291.680 + 322.920)/12 = 134.550,00.
    // NR: Recomposición 20.000 + 5.000 + 25.000/12 = 2.083,33; Incremento 80.000 + 20.000 + 100.000/12 = 8.333,33.
    // Remunerativo 1.749.150,00; NR 135.416,66; bruto 1.884.566,66.
    const r = liquidar({ ingreso: "2001-12-01" });
    expect(soloEstos(r, ["1001", "1010", "1020", "1003", "1011", "1021", "1002", "1012", "1022"])).toEqual({
      "1001": "1291680.00", "1010": "322920.00", "1020": "134550.00", "1003": "20000.00", "1011": "5000.00", "1021": "2083.33",
      "1002": "80000.00", "1012": "20000.00", "1022": "8333.33",
    });
    expect(totales(r)).toEqual({
      remunerativo: "1749150.00", noRemunerativo: "135416.66", bruto: "1884566.66",
      // 11 % = 192.406,50; 3 % = 52.474,50; 3 % × 1.884.566,66 = 56.537,00; 2 % = 37.691,3332→37.691,33; 0,5 % = 9.422,8333→9.422,83
      descuentos: "348532.16", neto: "1536034.50",
      // SIPA 15,5 % × 1.742.146,32 = 270.032,6796→270.032,68; FAL 43.553,658→43.553,66; OS 113.074,00; ART 56.537,00 + 2.010 = 58.547,00; Retiro 27.986,40; fijas 42.019,54
      contribuciones: "555213.28", costoTotal: "2439779.94",
    });
  });
});

describe("una ausencia injustificada (Administrativo A, 10 años)", () => {
  // 29 días liquidados y sin presentismo (condición ausencias_injustificadas == 0), ni sobre el haber ni sobre las sumas NR.
  // Básico 1.291.680 × 29/30 = 1.248.624,00; antigüedad 10 % = 124.862,40. Remunerativo = 1.373.486,40.
  // NR proporcional a los días (decisión del script, ver el todo de abajo): 20.000 × 29/30 = 19.333,33 (+10 % = 1.933,33);
  // 80.000 × 29/30 = 77.333,33 (+10 % = 7.733,33). NR = 106.333,32. Bruto = 1.479.819,72.
  const r = liquidar({ ausencias: "1" });
  it("1 día menos y sin presentismo", () => {
    expect(importes(r)["1020"]).toBeUndefined();
    expect(importes(r)["1021"]).toBeUndefined();
    expect(importes(r)["1022"]).toBeUndefined();
    expect(r.omitidos).toEqual(expect.arrayContaining([{ codigo: "1020", motivo: "CONDICION_FALSA" }, { codigo: "1021", motivo: "CONDICION_FALSA" }, { codigo: "1022", motivo: "CONDICION_FALSA" }]));
    expect(soloEstos(r, ["1001", "1010", "1003", "1011", "1002", "1012"])).toEqual({
      "1001": "1248624.00", "1010": "124862.40", "1003": "19333.33", "1011": "1933.33", "1002": "77333.33", "1012": "7733.33",
    });
  });
  it("totales, aportes y contribuciones", () => {
    expect(totales(r)).toEqual({
      remunerativo: "1373486.40", noRemunerativo: "106333.32", bruto: "1479819.72",
      // 11 % = 151.083,504→151.083,50; 3 % = 41.204,592→41.204,59; 3 % × 1.479.819,72 = 44.394,5916→44.394,59; 2 % = 29.596,3944→29.596,39; 0,5 % = 7.399,0986→7.399,10
      descuentos: "273678.17", neto: "1206141.55",
      // SIPA 15,5 % × 1.366.482,72 = 211.804,8216→211.804,82; FAL 34.162,068→34.162,07; OS 6 % = 88.789,1832→88.789,18; ART 44.394,5916 + 2.010 = 46.404,59;
      // Retiro 1,6 % × 1.373.486,40 = 21.975,7824→21.975,78; fijas 424,62 + 6.391,11 + 28.000 + 7.203,81
      contribuciones: "445155.98", costoTotal: "1924975.70",
    });
  });
  it.todo("¿las sumas no remunerativas se reducen por ausencia injustificada (19.333,33) o se pagan enteras (20.000)? El script las prorratea por días_liquidados; confirmar con el contador / el CCT");
});

describe("jornada parcial de 24 hs (mitad de la jornada de 48 hs, Art. 92 ter LCT)", () => {
  // Factor 24/48 = 1/2: básico 645.840,00; antigüedad 10 % = 64.584,00; presentismo (645.840 + 64.584)/12 = 59.202,00.
  // NR proporcionales: 10.000 (+1.000, presentismo 11.000/12 = 916,67) y 40.000 (+4.000, presentismo 44.000/12 = 3.666,67).
  // Remunerativo 769.626,00; NR 59.583,34; bruto 829.209,34.
  const r = liquidar({ horas: "24" });
  it("haberes, totales y lo que depende de porcentajes", () => {
    expect(soloEstos(r, ["1001", "1010", "1020", "1003", "1011", "1021", "1002", "1012", "1022"])).toEqual({
      "1001": "645840.00", "1010": "64584.00", "1020": "59202.00", "1003": "10000.00", "1011": "1000.00", "1021": "916.67",
      "1002": "40000.00", "1012": "4000.00", "1022": "3666.67",
    });
    expect(totales(r)).toMatchObject({
      remunerativo: "769626.00", noRemunerativo: "59583.34", bruto: "829209.34",
      // 11 % = 84.658,86; 3 % = 23.088,78; 3 % × 829.209,34 = 24.876,2802→24.876,28; 2 % = 16.584,1868→16.584,19; 0,5 % = 4.146,0467→4.146,05
      descuentos: "153354.16", neto: "675855.18",
    });
    expect(soloEstos(r, ["6010", "6020", "2010", "2020", "2021", "6130", "3012"])).toEqual({
      "6010": "84658.86", "6020": "23088.78", "2010": "24876.28", "2020": "16584.19", "2021": "4146.05",
      "6130": "49752.56", // 6 % × 829.209,34 = 49.752,5604
      "3012": "12314.02", // 1,6 % × 769.626 = 12.314,016
    });
  });
  it.todo("¿la detracción del SIPA (7.003,68) se proporciona a la jornada en el tiempo parcial? El motor la resta entera: SIPA 15,5 % × (769.626 − 7.003,68) = 118.206,46; si fuera proporcional (3.501,84) daría 118.749,24 y el FAL cambiaría igual");
  it.todo("¿las fijas del CCT (INACAP 6.391,11, OSECAC 28.000, Seguro de Vida 7.203,81), el SCVO 424,62 y la suma fija de ART 2.010,00 se proporcionan a la jornada parcial? Hoy se cargan enteras (diseño 5.1)");
});

describe("ingreso a mitad de mes (16 de diciembre de 2026)", () => {
  // Ingreso el 16: 30 − 15 = 15 días base 30; 0 años. Básico 1.291.680 × 15/30 = 645.840,00; presentismo 645.840/12 = 53.820,00.
  // NR: 20.000 × 15/30 = 10.000 (presentismo 833,33) y 80.000 × 15/30 = 40.000 (presentismo 3.333,33).
  // Remunerativo 699.660,00; NR 54.166,66; bruto 753.826,66.
  const r = liquidar({ ingreso: "2026-12-16" });
  it("15 días liquidados y totales", () => {
    expect(entradasDeCaso({ nmcaso: "x", fechaReglas: FECHA, netoEsperado: "0", reglas: r as never, entrada: { fechaIngreso: "2026-12-16", derivarDias: true } })).toMatchObject({ dias_vinculo: "15", dias_liquidados: "15", anios_antiguedad: "0" });
    expect(soloEstos(r, ["1001", "1020", "1003", "1021", "1002", "1022"])).toEqual({
      "1001": "645840.00", "1020": "53820.00", "1003": "10000.00", "1021": "833.33", "1002": "40000.00", "1022": "3333.33",
    });
    expect(totales(r)).toMatchObject({
      remunerativo: "699660.00", noRemunerativo: "54166.66", bruto: "753826.66",
      // 11 % = 76.962,60; 3 % = 20.989,80; 3 % × 753.826,66 = 22.614,7998→22.614,80; 2 % = 15.076,5332→15.076,53; 0,5 % = 3.769,1333→3.769,13
      descuentos: "139412.86", neto: "614413.80",
    });
    expect(soloEstos(r, ["6130", "3012"])).toEqual({ "6130": "45229.60", "3012": "11194.56" }); // 6 % × 753.826,66 = 45.229,5996; 1,6 % × 699.660
  });
  it.todo("mes parcial: ¿la detracción del SIPA y las fijas (INACAP, OSECAC, Seguro de Vida, SCVO, suma fija de ART) se prorratean por días? Hoy van enteras (SIPA 107.361,73 con detracción entera)");
});

describe("egreso a mitad de mes (10 de diciembre de 2026, ingreso 1-dic-2016)", () => {
  // Egreso el 10: 10 días base 30. La antigüedad se mide a la fecha de egreso: 10 años cumplidos el 1-dic-2026.
  // Básico 1.291.680 × 10/30 = 430.560,00; antigüedad 10 % = 43.056,00; presentismo (430.560 + 43.056)/12 = 473.616/12 = 39.468,00.
  // NR: Recomposición 20.000 × 10/30 = 6.666,67 (+10 % = 666,67; presentismo 7.333,34/12 = 611,1117→611,11);
  //     Incremento 80.000 × 10/30 = 26.666,67 (+10 % = 2.666,67; presentismo 29.333,34/12 = 2.444,445→2.444,45, mitad hacia arriba).
  // Remunerativo 513.084,00; NR 39.722,24; bruto 552.806,24.
  const r = liquidar({ egreso: "2026-12-10" });
  it("10 días liquidados y totales", () => {
    expect(entradasDeCaso({ nmcaso: "x", fechaReglas: FECHA, netoEsperado: "0", reglas: r as never, entrada: { fechaIngreso: "2016-12-01", fechaEgreso: "2026-12-10", derivarDias: true } })).toMatchObject({ dias_liquidados: "10", anios_antiguedad: "10" });
    expect(soloEstos(r, ["1001", "1010", "1020", "1003", "1011", "1021", "1002", "1012", "1022"])).toEqual({
      "1001": "430560.00", "1010": "43056.00", "1020": "39468.00", "1003": "6666.67", "1011": "666.67", "1021": "611.11",
      "1002": "26666.67", "1012": "2666.67", "1022": "2444.45",
    });
    expect(totales(r)).toMatchObject({
      remunerativo: "513084.00", noRemunerativo: "39722.24", bruto: "552806.24",
      // 11 % = 56.439,24; 3 % = 15.392,52; 3 % × 552.806,24 = 16.584,1872→16.584,19; 2 % = 11.056,1248→11.056,12; 0,5 % = 2.764,0312→2.764,03
      descuentos: "102236.10", neto: "450570.14",
    });
    expect(soloEstos(r, ["6130", "3012"])).toEqual({ "6130": "33168.37", "3012": "8209.34" }); // 6 % × 552.806,24 = 33.168,3744; 1,6 % × 513.084 = 8.209,344
  });
  it.todo("egreso: la liquidación final también lleva SAC proporcional, vacaciones no gozadas e indemnizaciones; este test solo cubre el mes (haberes, aportes y contribuciones)");
});

// ---------------------------------------------------------------------------
// Primer tropiezo real al probar: un legajo sin "Horas semanales" en su condición
// ---------------------------------------------------------------------------

describe("legajo sin horas semanales en la condición (el formulario las deja vacías por defecto)", () => {
  it("el motor no calcula (ENTRADA_FALTANTE) y el mensaje al usuario dice qué completar", () => {
    let error: { codigo: string; message: string; detalle?: unknown } | undefined;
    try { liquidar({ horas: null }); } catch (e) { error = e as typeof error; }
    expect(error?.codigo).toBe("ENTRADA_FALTANTE");
    const texto = mensajeErrorLegajo(error!.codigo, error!.message, error!.detalle);
    expect(texto).toMatch(/horas semanales/i);
    expect(texto).toMatch(/48/);
    expect(texto).not.toMatch(/variable de entrada/);
  });
  it("otros errores del motor conservan su mensaje original", () => {
    expect(mensajeErrorLegajo("CICLO_DEPENDENCIAS", "ciclo entre 0010 -> 0020")).toBe("ciclo entre 0010 -> 0020");
    expect(mensajeErrorLegajo("ENTRADA_FALTANTE", "falta anios", { variable: "anios_antiguedad" })).toBe("falta anios");
  });
});
