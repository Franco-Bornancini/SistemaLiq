import ExcelJS from "exceljs";
import { Decimal } from "decimal.js";
import {
  HOJAS, HOJA_LEAME, NOMBRE_FORMATO, ORDEN_HOJAS, VERSION_FORMATO, separarRama,
  type ClaveHoja, type Columna, type ModeloConvenio,
} from "./formato";

// Escribe la planilla de convenios: plantilla vacía, plantilla con un ejemplo o exportación de un convenio. Todo con el mismo
// código: lo que se exporta es exactamente lo que el lector (leer.ts) vuelve a importar. Valores como datos (nunca
// fórmulas de Excel); listas desplegables y formatos de celda en cada columna.

const FILAS_VALIDACION = 1000;
const AZUL = "FF1F3A5F";

export interface OpcionesEscritura {
  /** Texto del Léame: de dónde sale esta planilla (p. ej. «Exportada del convenio 130-75»). */
  origen?: string;
}

const dec = (v: string) => {
  const d = new Decimal(v);
  // Un número de Excel guarda 15 dígitos significativos: si no entra exacto, va como texto (no se pierde nada).
  return d.sd(true) <= 15 ? Number(v) : v;
};
const fecha = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);
const sino = (b: boolean) => (b ? "SI" : "NO");
const textoBases = (b: { base: string; signo: number }[]) => b.map((x) => (x.signo === -1 ? "-" : "") + x.base).join(";");

type Fila = Record<string, string | number | boolean | Date | null>;

/** Filas de cada hoja a partir del modelo, con los nombres de columna del formato. */
export function filasDe(m: ModeloConvenio): Record<ClaveHoja, Fila[]> {
  const categorias = [...m.categorias].sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo));
  const escalas = [...m.escalas].sort((a, b) => a.categoria.localeCompare(b.categoria) || a.desde.localeCompare(b.desde));
  const conceptos = [...m.conceptos].sort((a, b) => a.codigo.localeCompare(b.codigo));
  return {
    sindicato: m.sindicato ? [{ codigo: m.sindicato.codigo, nombre: m.sindicato.nombre, sigla: m.sindicato.sigla, cuit: m.sindicato.cuit }] : [],
    convenio: [{ codigo: m.convenio.codigo, nombre: m.convenio.nombre, rubro: m.convenio.rubro, sindicato: m.convenio.sindicato, activo: sino(m.convenio.activo) }],
    categorias: categorias.map((c) => {
      const { rama, nombre } = separarRama(c.nombre);
      return { codigo: c.codigo, nombre, rama, orden: c.orden, activa: sino(c.activa) };
    }),
    escalas: escalas.map((e) => ({ categoria: e.categoria, vigente_desde: fecha(e.desde), vigente_hasta: fecha(e.hasta), basico: dec(e.basico), tipo_valor: e.tipoValor, fuente: e.fuente })),
    escalasAdicionales: escalas.flatMap((e) =>
      [...e.valores].sort((a, b) => a.clave.localeCompare(b.clave)).map((v) => ({ categoria: e.categoria, vigente_desde: fecha(e.desde), clave: v.clave, descripcion: v.descripcion, tipo_valor: v.tipo, valor: dec(v.valor) }))
    ),
    conceptos: conceptos.flatMap((c) =>
      [...c.versiones].sort((a, b) => a.desde.localeCompare(b.desde)).map((v) => ({
        codigo: c.codigo, nombre: c.nombre, activo: sino(c.activo), vigente_desde: fecha(v.desde), vigente_hasta: fecha(v.hasta), tipo: v.tipo, formula: v.formula,
        cantidad: v.cantidad, condicion: v.condicion, orden: v.orden, imprime_recibo: sino(v.imprime), redondeo: v.redondeo, decimales: v.decimales, bases: textoBases(v.bases) || null, observaciones: v.observaciones,
      }))
    ),
    aplicacion: [...m.aplicaciones].sort((a, b) => a.concepto.localeCompare(b.concepto) || a.desde.localeCompare(b.desde)).map((a) => ({ concepto: a.concepto, vigente_desde: fecha(a.desde), vigente_hasta: fecha(a.hasta) })),
    parametrosConcepto: [...m.aplicaciones]
      .sort((a, b) => a.concepto.localeCompare(b.concepto) || a.desde.localeCompare(b.desde))
      .flatMap((a) => [...a.parametros].sort((x, y) => x.clave.localeCompare(y.clave)).map((p) => ({ concepto: a.concepto, aplica_desde: fecha(a.desde), clave: p.clave, tipo: p.tipo, valor: dec(p.valor) }))),
    parametrosLegales: [...m.parametrosLegales]
      .sort((a, b) => a.clave.localeCompare(b.clave) || a.desde.localeCompare(b.desde))
      .map((p) => ({ clave: p.clave, vigente_desde: fecha(p.desde), vigente_hasta: fecha(p.hasta), tipo: p.tipo, valor: p.tipo === "TEXTO" ? p.valor : dec(p.valor), descripcion: p.descripcion, fuente: p.fuente })),
  };
}

function formatoColumna(c: Columna): Partial<ExcelJS.Style> {
  switch (c.tipo) {
    case "fecha": return { numFmt: "yyyy-mm-dd" };
    case "codigo":
    case "texto": return { numFmt: "@" };
    case "lista": return { numFmt: "@" };
    case "entero": return { numFmt: "0" };
    case "decimal": return { numFmt: c.nombre === "basico" ? "#,##0.00" : "General" };
    default: return { numFmt: "@" };
  }
}

function validacion(c: Columna, letra: (hoja: ClaveHoja, col: string) => string, clave: ClaveHoja): ExcelJS.DataValidation | null {
  const aviso = { showErrorMessage: true, allowBlank: true, errorStyle: "stop" as const, errorTitle: c.nombre };
  switch (c.tipo) {
    case "fecha": return { type: "date", operator: "greaterThan", formulae: [new Date(Date.UTC(2000, 0, 1))], ...aviso, error: "Tiene que ser una fecha (AAAA-MM-DD)" };
    case "decimal": return { type: "decimal", operator: "greaterThanOrEqual", formulae: [0], ...aviso, error: "Tiene que ser un número mayor o igual a 0, con punto decimal" };
    case "entero": return { type: "whole", operator: "between", formulae: [0, c.nombre === "decimales" ? 6 : 100000], ...aviso, error: c.nombre === "decimales" ? "Entero de 0 a 6" : "Entero mayor o igual a 0" };
    case "sino": return { type: "list", formulae: ['"SI,NO"'], ...aviso, error: "SI o NO" };
    case "lista": return { type: "list", formulae: [`"${c.lista!.join(",")}"`], ...aviso, error: `Valores permitidos: ${c.lista!.join(", ")}` };
    default:
      if (c.nombre === "categoria" && clave !== "categorias") return { type: "list", formulae: [`Categorias!$A$2:$A$${FILAS_VALIDACION}`], ...aviso, error: "Elegí una categoría de la hoja Categorias" };
      // Los conceptos de sistema no están en la hoja Conceptos: acá la lista avisa pero no impide (errorStyle warning).
      if (c.nombre === "concepto") return { type: "list", formulae: [`Conceptos!$A$2:$A$${FILAS_VALIDACION}`], ...aviso, errorStyle: "warning", error: "Este código no está en la hoja Conceptos (¿es un concepto de sistema?)" };
      return null;
  }
}

function agregarHoja(wb: ExcelJS.Workbook, clave: ClaveHoja, filas: Fila[]) {
  const def = HOJAS[clave];
  const ws = wb.addWorksheet(def.nombre, { views: [{ state: "frozen", ySplit: 1 }] });
  const columnas = def.columnas as readonly Columna[];
  ws.columns = columnas.map((c) => ({ key: c.nombre, width: c.ancho ?? 16, style: formatoColumna(c) as ExcelJS.Style }));
  const cab = ws.getRow(1);
  columnas.forEach((c, i) => {
    const cell = cab.getCell(i + 1);
    cell.value = c.nombre;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.obligatoria ? AZUL : "FF5B7390" } };
    cell.alignment = { vertical: "middle" };
    cell.note = `${c.obligatoria ? "OBLIGATORIA. " : ""}${c.ayuda}`;
  });
  cab.height = 20;
  filas.forEach((f, r) => {
    columnas.forEach((c, i) => {
      const v = f[c.nombre];
      if (v !== null && v !== undefined) ws.getRow(r + 2).getCell(i + 1).value = v;
    });
  });
  const hasta = Math.max(FILAS_VALIDACION, filas.length + 200);
  columnas.forEach((c, i) => {
    const dv = validacion(c, () => "", clave);
    for (let r = 2; r <= hasta; r++) {
      const cell = ws.getRow(r).getCell(i + 1);
      cell.numFmt = formatoColumna(c).numFmt!;
      if (dv) cell.dataValidation = dv;
    }
  });
  // Celdas de fórmula, observaciones y similares: texto envuelto para poder leerlas.
  ["formula", "observaciones", "fuente", "descripcion", "condicion", "bases"].forEach((n) => {
    const i = columnas.findIndex((c) => c.nombre === n);
    if (i >= 0) ws.getColumn(i + 1).alignment = { vertical: "top", wrapText: true };
  });
  return ws;
}

function hojaLeame(wb: ExcelJS.Workbook, opciones: OpcionesEscritura) {
  const ws = wb.addWorksheet(HOJA_LEAME);
  ws.columns = [{ width: 24 }, { width: 38 }, { width: 18 }, { width: 70 }];
  ws.getCell("A1").value = "Planilla de convenios de VETRIA";
  ws.getCell("A1").font = { bold: true, size: 16, color: { argb: AZUL } };
  ws.getCell("A3").value = "Formato";
  ws.getCell("B3").value = NOMBRE_FORMATO;
  ws.getCell("A4").value = "Versión del formato";
  ws.getCell("B4").value = VERSION_FORMATO;
  ws.getCell("A5").value = "Origen";
  ws.getCell("B5").value = opciones.origen ?? "Plantilla";
  for (const r of [3, 4, 5]) ws.getCell(`A${r}`).font = { bold: true };
  ws.getCell("C3").value = "← No modificar B3 ni B4: el importador las controla.";
  ws.getCell("C3").font = { italic: true, color: { argb: "FF9B1C1C" } };

  const texto = [
    "CÓMO SE USA",
    "1. Completá las hojas de arriba hacia abajo: Sindicato, Convenio, Categorias, Escalas, Escalas adicionales, Conceptos, Aplicacion, Parametros concepto, Parametros legales.",
    "2. Los encabezados de la fila 1 son fijos (el orden de las columnas no importa). Las columnas con encabezado azul oscuro son obligatorias; pasá el mouse por el encabezado para ver la ayuda.",
    "3. Subila en Vetria: primero se muestra una VISTA PREVIA (qué se crea, qué se corrige, qué ya está igual y qué se rechaza); recién cuando confirmás se aplica. Subir la misma planilla dos veces no duplica nada.",
    "",
    "REGLAS",
    "• Fechas AAAA-MM-DD (también dd/mm/aaaa). Los extremos son inclusive; vigente_hasta vacío = sin fin. Los tramos de lo mismo no se pueden superponer.",
    "• Números con punto decimal y sin separador de miles. Los porcentajes van como fracción: 0.11 = 11 %. 1/12 va en la fórmula (/ 12).",
    "• Los códigos se escriben como texto (las columnas ya vienen con formato texto). Un código de concepto empieza con un número: 1001, 1010, 2001…",
    "• Las fórmulas son texto del lenguaje de Vetria (no empiezan con =). Una celda con fórmula de Excel se rechaza: el archivo se lee como datos y nunca se evalúa nada.",
    "• La hoja Conceptos tiene UNA FILA POR VERSIÓN de cada concepto (si cambia la fórmula en el tiempo, repetí el código con otra vigencia). La hoja Aplicacion dice desde cuándo se liquida cada uno en este convenio.",
    "• Las sumas no remunerativas por acuerdo y los adicionales son conceptos como cualquier otro: tipo NO_REMUNERATIVO o REMUNERATIVO, con las bases con que se gravan.",
    "• Los parámetros legales son GLOBALES (los comparten todos los convenios): cargá solo los que correspondan.",
    "",
    "EJEMPLOS DE FÓRMULAS",
    "basico_escala * minimo(horas_semanales, param.jornada_completa_hs) / param.jornada_completa_hs",
    "c1001 * param.porcentaje_antiguedad * anios_antiguedad",
    "(c1001 + c1010) / 12        condición:  ausencias_injustificadas == 0",
    "tope(base.JUBILACION, legal.demo.tope_base_a) * legal.demo.alicuota_aporte_a",
    "",
    "Especificación completa: docs/convenios-excel-formato.md. Para ver una planilla completa, descargá la plantilla con el ejemplo de Comercio (CCT 130/75).",
  ];
  texto.forEach((t, i) => {
    const cell = ws.getCell(`A${7 + i}`);
    cell.value = t;
    if (t && t === t.toUpperCase() && !t.startsWith("•") && !/^\d\./.test(t) && !t.includes("  ")) cell.font = { bold: true, color: { argb: AZUL } };
    ws.mergeCells(`A${7 + i}:D${7 + i}`);
    cell.alignment = { wrapText: true, vertical: "top" };
    if (t.length > 110) ws.getRow(7 + i).height = 15 * Math.ceil(t.length / 120);
  });

  // Hojas y columnas (generado del mismo formato.ts que usa el lector)
  let r = 7 + texto.length + 1;
  ws.getCell(`A${r}`).value = "HOJAS Y COLUMNAS";
  ws.getCell(`A${r}`).font = { bold: true, color: { argb: AZUL } };
  r++;
  ["Hoja", "Columna", "Obligatoria", "Qué lleva"].forEach((t, i) => {
    const cell = ws.getRow(r).getCell(i + 1);
    cell.value = t;
    cell.font = { bold: true };
  });
  r++;
  for (const k of ORDEN_HOJAS) {
    for (const c of HOJAS[k].columnas as readonly Columna[]) {
      ws.getRow(r).getCell(1).value = HOJAS[k].nombre;
      ws.getRow(r).getCell(2).value = c.nombre;
      ws.getRow(r).getCell(3).value = c.obligatoria ? "SI" : "";
      ws.getRow(r).getCell(4).value = c.ayuda;
      r++;
    }
  }
  return ws;
}

export async function escribirPlanilla(modelo: ModeloConvenio | null, opciones: OpcionesEscritura = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Vetria";
  wb.created = new Date();
  hojaLeame(wb, opciones);
  const filas = modelo ? filasDe(modelo) : null;
  for (const k of ORDEN_HOJAS) agregarHoja(wb, k, filas?.[k] ?? []);
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

// ---------------------------------------------------------------------------
// Forma canónica (para comparar dos modelos sin depender del orden ni del origen en la planilla)
// ---------------------------------------------------------------------------

export function canonizar(m: ModeloConvenio) {
  const sinOrigen = <T extends { origen?: unknown }>(x: T): Omit<T, "origen"> => {
    const { origen: _o, ...resto } = x;
    return resto;
  };
  const num = (v: string) => new Decimal(v).toString();
  return {
    sindicato: m.sindicato ? sinOrigen(m.sindicato) : null,
    convenio: sinOrigen(m.convenio),
    categorias: [...m.categorias].map(sinOrigen).sort((a, b) => a.codigo.localeCompare(b.codigo)),
    escalas: [...m.escalas]
      .map((e) => ({ ...sinOrigen(e), basico: num(e.basico), valores: [...e.valores].map((v) => ({ ...sinOrigen(v), valor: num(v.valor) })).sort((a, b) => a.clave.localeCompare(b.clave)) }))
      .sort((a, b) => a.categoria.localeCompare(b.categoria) || a.desde.localeCompare(b.desde)),
    conceptos: [...m.conceptos]
      .map((c) => ({ ...sinOrigen(c), versiones: [...c.versiones].map((v) => ({ ...sinOrigen(v), bases: [...v.bases].sort((a, b) => a.base.localeCompare(b.base)) })).sort((a, b) => a.desde.localeCompare(b.desde)) }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo)),
    aplicaciones: [...m.aplicaciones]
      .map((a) => ({ ...sinOrigen(a), parametros: [...a.parametros].map((p) => ({ ...sinOrigen(p), valor: num(p.valor) })).sort((x, y) => x.clave.localeCompare(y.clave)) }))
      .sort((a, b) => a.concepto.localeCompare(b.concepto) || a.desde.localeCompare(b.desde)),
    parametrosLegales: [...m.parametrosLegales]
      .map((p) => ({ ...sinOrigen(p), valor: p.tipo === "TEXTO" ? p.valor : num(p.valor) }))
      .sort((a, b) => a.clave.localeCompare(b.clave) || a.desde.localeCompare(b.desde)),
  };
}
