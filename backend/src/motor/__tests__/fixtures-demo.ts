// Datos DEMO de Transporte Norte, espejo de scripts/cargar-demo.ts (valores
// inventados, no normativos). Los importes esperados están calculados a mano,
// con la misma cuenta que hace cargar-demo.ts, y escritos literalmente.
import type { CasoReferenciaDatos } from "../casos";
import type { ConceptoDato, DatosReglas, ContextoReglas, VersionConceptoDato } from "../reglas";
import type { ConceptoRegla, ReglasCalculo } from "../tipos";

const TODAS = ["JUBILACION", "INSSJP", "OBRA_SOCIAL", "CONTRIBUCIONES", "ART", "SINDICAL", "SAC"].map((base) => ({ base, signo: 1 }));

function version(id: string, p: Partial<VersionConceptoDato> & Pick<VersionConceptoDato, "descripcion" | "tipo" | "formula" | "ordenCalculo">): VersionConceptoDato {
  return {
    idconceptoversion: id, vigenteDesde: "2026-01-01", vigenteHasta: null, formulaCantidad: null, condicion: null,
    imprimeRecibo: true, modoRedondeo: "MATEMATICO", decimalesRedondeo: 2, bases: [], dependencias: [], ...p,
  };
}

const CONV = 10;
const EMP = 1;
const CAT = 100;

const concepto = (id: string, codigo: string, alcance: ConceptoDato["alcance"], v: VersionConceptoDato): ConceptoDato => ({
  idconcepto: id, alcance, idconvenio: alcance === "CONVENIO" ? CONV : null, idempresa: null, codigo, activo: true, versiones: [v],
});

export const DATOS_DEMO: DatosReglas = {
  conceptos: [
    concepto("1", "0010", "CONVENIO", version("101", { descripcion: "Sueldo básico", tipo: "REMUNERATIVO", formula: "basico_escala", ordenCalculo: 10, bases: TODAS })),
    concepto("2", "0020", "CONVENIO", version("102", { descripcion: "Antigüedad", tipo: "REMUNERATIVO", formula: "c0010 * param.porcentaje_antiguedad * anios_antiguedad", ordenCalculo: 20, bases: TODAS, dependencias: ["1"] })),
    concepto("3", "0030", "CONVENIO", version("103", { descripcion: "Presentismo", tipo: "REMUNERATIVO", formula: "(c0010 + c0020) * param.porcentaje_presentismo", condicion: "ausencias_injustificadas == 0", ordenCalculo: 30, bases: TODAS, dependencias: ["1", "2"] })),
    concepto("4", "0100", "CONVENIO", version("104", { descripcion: "Viáticos (no remunerativo)", tipo: "NO_REMUNERATIVO", formula: "escala.valor_viatico * dias_trabajados", ordenCalculo: 100 })),
    concepto("5", "5010", "SISTEMA", version("105", { descripcion: "Aporte DEMO A", tipo: "APORTE", formula: "tope(base.JUBILACION, legal.demo.tope_base_a) * legal.demo.alicuota_aporte_a", ordenCalculo: 500 })),
    concepto("6", "5900", "SISTEMA", version("106", { descripcion: "Adelantos", tipo: "DESCUENTO", formula: "adelantos", ordenCalculo: 590 })),
    concepto("7", "9010", "SISTEMA", version("107", { descripcion: "Contribución DEMO A", tipo: "CONTRIBUCION", formula: "base.CONTRIBUCIONES * legal.demo.alicuota_contribucion_a", ordenCalculo: 900, imprimeRecibo: false })),
  ],
  convenioConceptos: [
    { idconvenio: CONV, idconcepto: "2", vigenteDesde: "2026-01-01", vigenteHasta: null, parametros: [{ clave: "porcentaje_antiguedad", valor: "0.010000" }] },
    { idconvenio: CONV, idconcepto: "3", vigenteDesde: "2026-01-01", vigenteHasta: null, parametros: [{ clave: "porcentaje_presentismo", valor: "0.080000" }] },
    { idconvenio: CONV, idconcepto: "5", vigenteDesde: "2026-01-01", vigenteHasta: null, parametros: [] },
    { idconvenio: CONV, idconcepto: "6", vigenteDesde: "2026-01-01", vigenteHasta: null, parametros: [] },
    { idconvenio: CONV, idconcepto: "7", vigenteDesde: "2026-01-01", vigenteHasta: null, parametros: [] },
  ],
  empresaConceptos: [],
  parametrosLegales: [
    { clave: "demo.alicuota_aporte_a", vigenteDesde: "2026-01-01", vigenteHasta: "2026-06-30", valor: "0.050000" },
    { clave: "demo.alicuota_aporte_a", vigenteDesde: "2026-07-01", vigenteHasta: null, valor: "0.060000" },
    { clave: "demo.alicuota_contribucion_a", vigenteDesde: "2026-01-01", vigenteHasta: null, valor: "0.100000" },
    { clave: "demo.tope_base_a", vigenteDesde: "2026-01-01", vigenteHasta: null, valor: "5000000.000000" },
  ],
  escalas: [
    { idescala: "1", idcategoria: CAT, vigenteDesde: "2026-01-01", vigenteHasta: "2026-08-31", basico: "1000000.00", valores: [{ clave: "valor_viatico", valor: "5000.000000" }] },
    { idescala: "2", idcategoria: CAT, vigenteDesde: "2026-09-01", vigenteHasta: null, basico: "1100000.00", valores: [{ clave: "valor_viatico", valor: "5500.000000" }] },
  ],
};

export const CONTEXTO_NORTE_OCTUBRE: ContextoReglas = { fechaReglas: "2026-10-31", idempresa: EMP, idconvenio: CONV, idcategoria: CAT };

/** Mismas reglas ya resueltas, escritas a mano (no pasan por resolverReglas). */
export const REGLAS_NORTE_OCTUBRE: ReglasCalculo = {
  fechaReglas: "2026-10-31",
  conceptos: DATOS_DEMO.conceptos.map((c): ConceptoRegla => {
    const v = c.versiones[0];
    const cc = DATOS_DEMO.convenioConceptos.find((x) => x.idconcepto === c.idconcepto);
    return {
      idconcepto: c.idconcepto, idconceptoversion: v.idconceptoversion, codigo: c.codigo, descripcion: v.descripcion, tipo: v.tipo, formula: v.formula,
      formulaCantidad: null, condicion: v.condicion, ordenCalculo: v.ordenCalculo, imprimeRecibo: v.imprimeRecibo, modoRedondeo: v.modoRedondeo,
      decimalesRedondeo: v.decimalesRedondeo, bases: v.bases, dependencias: v.dependencias.map((id) => DATOS_DEMO.conceptos.find((x) => x.idconcepto === id)!.codigo),
      parametros: Object.fromEntries((cc?.parametros ?? []).map((p) => [p.clave, p.valor])),
    };
  }),
  parametrosLegales: { "demo.alicuota_aporte_a": "0.060000", "demo.alicuota_contribucion_a": "0.100000", "demo.tope_base_a": "5000000.000000" },
  escala: { idcategoria: CAT, idescala: "2", basico: "1100000.00", valores: { valor_viatico: "5500.000000" } },
};

// Legajos 1, 2 y 3 de Norte: ingreso 2015-03-01, 2016-03-01 y 2017-03-01.
// Novedades de octubre de 2026 de cargar-demo.ts.
export const CASOS_REFERENCIA: CasoReferenciaDatos[] = [
  {
    nmcaso: "DEMO: conductor sin ausencias (legajo 1, 11 años)",
    fechaReglas: "2026-10-31",
    entrada: { fechaIngreso: "2015-03-01", novedades: [{ claveRegla: "dias_trabajados", valor: "22" }] },
    reglas: REGLAS_NORTE_OCTUBRE,
    netoEsperado: "1360559.20",
    itemsEsperados: [
      { codigo: "0010", importe: "1100000.00" },
      { codigo: "0020", importe: "121000.00" },
      { codigo: "0030", importe: "97680.00" },
      { codigo: "0100", importe: "121000.00" },
      { codigo: "5010", importe: "79120.80" },
      { codigo: "9010", importe: "131868.00" },
    ],
  },
  {
    nmcaso: "DEMO: con una ausencia injustificada, sin presentismo (legajo 2, 10 años)",
    fechaReglas: "2026-10-31",
    entrada: {
      fechaIngreso: "2016-03-01",
      novedades: [{ claveRegla: "dias_trabajados", valor: "20" }, { claveRegla: "ausencias_injustificadas", valor: "1" }],
    },
    reglas: REGLAS_NORTE_OCTUBRE,
    netoEsperado: "1247400.00",
    itemsEsperados: [
      { codigo: "0010", importe: "1100000.00" },
      { codigo: "0020", importe: "110000.00" },
      { codigo: "0100", importe: "110000.00" },
      { codigo: "5010", importe: "72600.00" },
      { codigo: "9010", importe: "121000.00" },
    ],
  },
  {
    nmcaso: "DEMO: con adelanto de 50000 (legajo 3, 9 años)",
    fechaReglas: "2026-10-31",
    entrada: {
      fechaIngreso: "2017-03-01",
      novedades: [{ claveRegla: "dias_trabajados", valor: "22" }, { claveRegla: "adelantos", valor: "50000" }],
    },
    reglas: REGLAS_NORTE_OCTUBRE,
    netoEsperado: "1288224.80",
    itemsEsperados: [
      { codigo: "0010", importe: "1100000.00" },
      { codigo: "0020", importe: "99000.00" },
      { codigo: "0030", importe: "95920.00" },
      { codigo: "0100", importe: "121000.00" },
      { codigo: "5010", importe: "77695.20" },
      { codigo: "5900", importe: "50000.00" },
      { codigo: "9010", importe: "129492.00" },
    ],
  },
];
