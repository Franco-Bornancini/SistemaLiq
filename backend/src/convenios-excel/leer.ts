import ExcelJS from "exceljs";
import { Decimal } from "decimal.js";
import { LIMITES, tamanioDescomprimido } from "../importacion/lector";
import { ErrorCelda, parsearFecha, parsearNumero } from "../importacion/valores";
import { ServiceError } from "../utils/errores";
import {
  HOJAS, HOJA_LEAME, LIMITES_EXCEL, NOMBRE_FORMATO, ORDEN_HOJAS, VERSION_FORMATO, nombreCompletoCategoria, normalizarNombre,
  type ClaveHoja, type Columna, type ModeloAplicacion, type ModeloBase, type ModeloCategoria, type ModeloConcepto, type ModeloConvenio,
  type ModeloEscala, type ModeloParametroLegal, type ModeloVersion, type Origen, type Problema,
} from "./formato";

// Lee la planilla de convenios como DATOS: ninguna celda se evalúa (una fórmula de Excel es un error),
// se acotan filas, columnas y tamaño, y todos los problemas se acumulan citando hoja, fila y columna.
// No toca la base: devuelve el modelo canónico (formato.ts) y los problemas.

export interface ResultadoLectura {
  modelo: ModeloConvenio | null;
  errores: Problema[];
  advertencias: Problema[];
}

const lanzar = (m: string, status = 400) => new ServiceError(m, status);
const esZip = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

class ErrorLectura extends Error {
  constructor(public codigo: string, mensaje: string) {
    super(mensaje);
  }
}

// ---------------------------------------------------------------------------
// Celdas
// ---------------------------------------------------------------------------

function valorCrudo(cell: ExcelJS.Cell): unknown {
  const v = cell.value as ExcelJS.CellValue;
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v !== "object") return v;
  if ("formula" in v || "sharedFormula" in v) throw new ErrorLectura("CELDA_CON_FORMULA_EXCEL", "la celda tiene una fórmula de Excel: se leen solo datos, no se evalúa nada. Pegá el valor como texto");
  if ("error" in v) throw new ErrorLectura("CELDA_CON_ERROR", `la celda tiene un error de Excel (${(v as { error: string }).error})`);
  if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("");
  if ("text" in v) return (v as ExcelJS.CellHyperlinkValue).text;
  throw new ErrorLectura("VALOR_INVALIDO", "tipo de celda no soportado");
}

// Número de una celda. El formato usa PUNTO decimal ("0.005", "1.500" = 1,5): un decimal simple se toma tal cual (sin la regla argentina
// de miles de parsearNumero, que leería "0.005" como 5). Las formas con coma ("1.234,50") siguen yendo por parsearNumero.
function numero(v: unknown): string | null {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new ErrorCelda("Número inválido", "VALOR_INVALIDO");
    return new Decimal(v).toFixed();
  }
  const t = typeof v === "string" ? v.trim().replace(/^\$\s*/, "") : v;
  if (typeof t === "string" && /^-?\d+(\.\d+)?$/.test(t)) return new Decimal(t).toFixed();
  return parsearNumero(v);
}

const vacio = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

const SI = new Set(["SI", "SÍ", "S", "X", "1", "VERDADERO", "TRUE", "YES"]);
const NO = new Set(["NO", "N", "0", "FALSO", "FALSE"]);

function parsear(col: Columna, v: unknown): unknown {
  if (vacio(v)) return null;
  const largo = col.nombre === "formula" || col.nombre === "observaciones" || col.nombre === "cantidad" || col.nombre === "condicion" ? 2000 : 300;
  switch (col.tipo) {
    case "texto": {
      const t = String(v).trim();
      if (t.length > largo) throw new ErrorLectura("VALOR_INVALIDO", `supera el máximo de ${largo} caracteres`);
      return t;
    }
    case "codigo": {
      if (typeof v === "number") {
        if (!Number.isInteger(v)) throw new ErrorLectura("VALOR_INVALIDO", `"${v}" no es un código válido`);
        return String(v);
      }
      if (v instanceof Date || typeof v === "boolean") throw new ErrorLectura("VALOR_INVALIDO", "se esperaba un código de texto");
      const t = String(v).trim();
      if (t.length > 100 || /[\u0000-\u001f]/.test(t)) throw new ErrorLectura("VALOR_INVALIDO", "código inválido");
      return t;
    }
    case "fecha": {
      try {
        const f = parsearFecha(v);
        return f ? f.toISOString().slice(0, 10) : null;
      } catch (e) {
        if (e instanceof ErrorCelda) throw new ErrorLectura("VALOR_INVALIDO", e.message);
        throw e;
      }
    }
    case "decimal": {
      try {
        return numero(typeof v === "boolean" ? String(v) : v);
      } catch (e) {
        if (e instanceof ErrorCelda) throw new ErrorLectura("VALOR_INVALIDO", e.message);
        throw e;
      }
    }
    case "entero": {
      let n: string | null;
      try {
        n = numero(v);
      } catch (e) {
        if (e instanceof ErrorCelda) throw new ErrorLectura("VALOR_INVALIDO", e.message);
        throw e;
      }
      if (n === null || !/^-?\d+$/.test(n)) throw new ErrorLectura("VALOR_INVALIDO", `"${String(v).trim()}" no es un número entero`);
      return Number(n);
    }
    case "sino": {
      if (typeof v === "boolean") return v;
      const t = String(v).trim().toUpperCase();
      if (SI.has(t)) return true;
      if (NO.has(t)) return false;
      throw new ErrorLectura("LISTA_INVALIDA", `"${String(v).trim()}" no es SI ni NO`);
    }
    case "lista": {
      const t = String(v).trim().toUpperCase().replace(/\s+/g, "_");
      if (!col.lista!.includes(t)) throw new ErrorLectura("LISTA_INVALIDA", `"${String(v).trim()}" no es un valor permitido (${col.lista!.join(", ")})`);
      return t;
    }
  }
}

// ---------------------------------------------------------------------------
// Hojas
// ---------------------------------------------------------------------------

type Registro = Record<string, unknown> & { __origen: Origen };

interface Contexto {
  errores: Problema[];
  advertencias: Problema[];
}

const error = (cx: Contexto, hoja: string, fila: number | null, columna: string | null, codigo: string, mensaje: string) => cx.errores.push({ hoja, fila, columna, codigo, mensaje });

function leerHoja(cx: Contexto, wb: ExcelJS.Workbook, clave: ClaveHoja, nombresHojas: Map<string, ExcelJS.Worksheet>): Registro[] {
  const def = HOJAS[clave];
  const ws = nombresHojas.get(normalizarNombre(def.nombre));
  if (!ws) {
    error(cx, def.nombre, null, null, "HOJA_FALTANTE", `Falta la hoja "${def.nombre}" (descargá la plantilla para ver el formato)`);
    return [];
  }
  if (ws.rowCount > 20000) {
    error(cx, def.nombre, null, null, "LIMITE_EXCEDIDO", "La hoja tiene demasiadas filas");
    return [];
  }
  // Encabezados
  const fila1 = ws.getRow(1);
  const columnasDef = new Map<string, Columna>((def.columnas as readonly Columna[]).map((c) => [normalizarNombre(c.nombre), c]));
  const columnaDe = new Map<number, Columna>();
  const vistas = new Set<string>();
  const tope = Math.min(Math.max(fila1.cellCount, fila1.actualCellCount), LIMITES_EXCEL.columnas + 5);
  if (fila1.cellCount > LIMITES_EXCEL.columnas) error(cx, def.nombre, 1, null, "LIMITE_EXCEDIDO", `La hoja tiene más de ${LIMITES_EXCEL.columnas} columnas`);
  for (let i = 1; i <= tope; i++) {
    let texto: unknown;
    try {
      texto = valorCrudo(fila1.getCell(i));
    } catch (e) {
      if (e instanceof ErrorLectura) error(cx, def.nombre, 1, null, e.codigo, `Encabezado de la columna ${i}: ${e.message}`);
      continue;
    }
    if (vacio(texto)) continue;
    const k = normalizarNombre(String(texto));
    const col = columnasDef.get(k);
    if (!col) {
      error(cx, def.nombre, 1, String(texto).trim(), "COLUMNA_DESCONOCIDA", `La columna "${String(texto).trim()}" no existe en el formato (columnas: ${def.columnas.map((c) => c.nombre).join(", ")})`);
      continue;
    }
    if (vistas.has(k)) {
      error(cx, def.nombre, 1, col.nombre, "COLUMNA_DESCONOCIDA", `La columna "${col.nombre}" está repetida`);
      continue;
    }
    vistas.add(k);
    columnaDe.set(i, col);
  }
  let faltan = false;
  for (const c of def.columnas as readonly Columna[]) {
    if (c.obligatoria && !vistas.has(normalizarNombre(c.nombre))) {
      error(cx, def.nombre, 1, c.nombre, "COLUMNA_FALTANTE", `Falta la columna obligatoria "${c.nombre}"`);
      faltan = true;
    }
  }
  if (faltan) return [];

  const registros: Registro[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const reg: Record<string, unknown> = {};
    let hayDatos = false;
    let hayError = false;
    for (const [i, col] of columnaDe) {
      let crudo: unknown;
      try {
        crudo = valorCrudo(row.getCell(i));
        if (!vacio(crudo)) hayDatos = true;
        reg[col.nombre] = parsear(col, crudo);
      } catch (e) {
        if (!(e instanceof ErrorLectura)) throw e;
        hayDatos = true;
        hayError = true;
        error(cx, def.nombre, r, col.nombre, e.codigo, `${col.nombre}: ${e.message}`);
        reg[col.nombre] = null;
      }
    }
    // Celdas con datos fuera de las columnas conocidas (a la derecha del encabezado): se ignoran, pero una fórmula de Excel no.
    if (!hayDatos) continue;
    if (registros.length >= LIMITES_EXCEL.filasPorHoja) {
      error(cx, def.nombre, r, null, "LIMITE_EXCEDIDO", `La hoja supera el máximo de ${LIMITES_EXCEL.filasPorHoja} filas`);
      break;
    }
    if (hayError) {
      // El error ya está informado; la fila no se arma (no se inventan valores).
      registros.push(Object.assign(reg, { __origen: { hoja: def.nombre, fila: r }, __invalida: true }) as Registro);
      continue;
    }
    for (const col of def.columnas as readonly Columna[]) {
      if (col.obligatoria && vacio(reg[col.nombre])) {
        error(cx, def.nombre, r, col.nombre, "CAMPO_OBLIGATORIO", `${col.nombre}: es obligatorio`);
        hayError = true;
      }
    }
    registros.push(Object.assign(reg, { __origen: { hoja: def.nombre, fila: r } }, hayError ? { __invalida: true } : {}) as Registro);
  }
  if ("maxFilas" in def && registros.length > def.maxFilas!) {
    error(cx, def.nombre, registros[def.maxFilas!].__origen.fila, null, "DUPLICADO", `La hoja ${def.nombre} admite como máximo ${def.maxFilas} fila(s)`);
  }
  return registros;
}

const valida = (r: Registro) => !(r as Record<string, unknown>).__invalida;
const s = (r: Registro, k: string) => (r[k] as string | null) ?? null;

// Valor numérico de una fila según su tipo: BOOLEANO admite SI/NO; el resto, un número. Informa el error y devuelve null.
function numeroPorTipo(cx: Contexto, r: Registro, tipo: string | null): string | null {
  const crudo = r.valor;
  try {
    if (tipo === 'BOOLEANO' && typeof crudo === 'string' && /^(SI|SÍ|NO|VERDADERO|FALSO|TRUE|FALSE)$/i.test(crudo.trim())) return /^(SI|SÍ|VERDADERO|TRUE)$/i.test(crudo.trim()) ? '1' : '0';
    return numero(crudo);
  } catch (e) {
    error(cx, r.__origen.hoja, r.__origen.fila, 'valor', 'VALOR_INVALIDO', `valor: ${(e as Error).message}`);
    return null;
  }
}

function bases(cx: Contexto, r: Registro): ModeloBase[] {
  const texto = s(r, "bases");
  if (!texto) return [];
  const res: ModeloBase[] = [];
  for (const parte of texto.split(/[;,]/)) {
    let p = parte.trim().toUpperCase();
    if (!p) continue;
    let signo: 1 | -1 = 1;
    if (p.startsWith("-")) {
      signo = -1;
      p = p.slice(1).trim();
    } else if (p.startsWith("+")) p = p.slice(1).trim();
    if (!/^[A-Z][A-Z0-9_]*$/.test(p)) error(cx, r.__origen.hoja, r.__origen.fila, "bases", "VALOR_INVALIDO", `bases: "${parte.trim()}" no es un código de base`);
    else if (res.some((b) => b.base === p)) error(cx, r.__origen.hoja, r.__origen.fila, "bases", "DUPLICADO", `bases: la base ${p} está repetida`);
    else res.push({ base: p, signo });
  }
  return res;
}

// ---------------------------------------------------------------------------
// Libro
// ---------------------------------------------------------------------------

export async function leerPlanillaConvenio(buf: Buffer, nombreArchivo: string): Promise<ResultadoLectura> {
  if (buf.length === 0) throw lanzar("El archivo está vacío");
  if (buf.length > LIMITES.bytes) throw lanzar(`El archivo supera los ${LIMITES.bytes / 1024 / 1024} MB`, 413);
  if (!esZip(buf) || !/\.xlsx$/i.test(nombreArchivo)) throw lanzar("Solo se aceptan planillas .xlsx");
  if (tamanioDescomprimido(buf) > LIMITES.bytesDescomprimidos) throw lanzar("El archivo descomprimido es demasiado grande");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
  } catch {
    throw lanzar("No se pudo leer el archivo .xlsx (¿está dañado o protegido con contraseña?)");
  }

  const cx: Contexto = { errores: [], advertencias: [] };
  const hojas = new Map(wb.worksheets.map((w) => [normalizarNombre(w.name), w]));

  // Identificación y versión (Léame!B3 y B4)
  const leame = hojas.get(normalizarNombre(HOJA_LEAME));
  if (!leame) {
    error(cx, HOJA_LEAME, null, null, "FORMATO_INVALIDO", `No parece una planilla de convenios de Vetria: falta la hoja "${HOJA_LEAME}". Descargá la plantilla`);
    return { modelo: null, ...cx };
  }
  let formato: unknown, version: unknown;
  try {
    formato = valorCrudo(leame.getCell("B3"));
    version = valorCrudo(leame.getCell("B4"));
  } catch (e) {
    if (!(e instanceof ErrorLectura)) throw e;
    error(cx, HOJA_LEAME, 3, null, e.codigo, `Identificación del formato: ${e.message}`);
    return { modelo: null, ...cx };
  }
  if (String(formato ?? "").trim().toUpperCase() !== NOMBRE_FORMATO) {
    error(cx, HOJA_LEAME, 3, "B3", "FORMATO_INVALIDO", `Léame!B3 tiene que decir ${NOMBRE_FORMATO}: esta planilla no es del formato de convenios de Vetria`);
    return { modelo: null, ...cx };
  }
  const v = Number(typeof version === "string" ? version.trim() : version);
  if (!Number.isInteger(v) || v < 1) {
    error(cx, HOJA_LEAME, 4, "B4", "FORMATO_INVALIDO", "Léame!B4 tiene que tener el número de versión del formato");
    return { modelo: null, ...cx };
  }
  if (v > VERSION_FORMATO) {
    error(cx, HOJA_LEAME, 4, "B4", "VERSION_NO_SOPORTADA", `La planilla es de la versión ${v} del formato y este sistema llega hasta la ${VERSION_FORMATO}`);
    return { modelo: null, ...cx };
  }

  const datos = {} as Record<ClaveHoja, Registro[]>;
  for (const k of ORDEN_HOJAS) datos[k] = leerHoja(cx, wb, k, hojas);
  if (cx.errores.some((e) => e.codigo === "HOJA_FALTANTE" || e.codigo === "COLUMNA_FALTANTE")) return { modelo: null, ...cx };

  const modelo = armar(cx, datos);
  return { modelo, ...cx };
}

// ---------------------------------------------------------------------------
// Armado del modelo a partir de las filas (solo vínculos entre hojas; el resto lo valida validar.ts)
// ---------------------------------------------------------------------------

function armar(cx: Contexto, d: Record<ClaveHoja, Registro[]>): ModeloConvenio | null {
  const sinc = d.sindicato.filter(valida)[0] ?? null;
  const conv = d.convenio.filter(valida);
  if (d.convenio.length === 0) {
    error(cx, "Convenio", null, null, "CAMPO_OBLIGATORIO", "La hoja Convenio necesita exactamente una fila con los datos del convenio");
    return null;
  }
  if (conv.length === 0) return null; // la fila del convenio tiene errores ya informados
  const c0 = conv[0];

  const categorias: ModeloCategoria[] = d.categorias.filter(valida).map((r) => ({
    codigo: s(r, "codigo")!,
    nombre: nombreCompletoCategoria(s(r, "rama"), s(r, "nombre")!),
    orden: (r.orden as number | null) ?? 0,
    activa: (r.activa as boolean | null) ?? true,
    origen: r.__origen,
  }));

  const escalas: ModeloEscala[] = d.escalas.filter(valida).map((r) => ({
    categoria: s(r, "categoria")!,
    desde: s(r, "vigente_desde")!,
    hasta: s(r, "vigente_hasta"),
    basico: s(r, "basico")!,
    tipoValor: (s(r, "tipo_valor") ?? "MENSUAL") as ModeloEscala["tipoValor"],
    fuente: s(r, "fuente"),
    valores: [],
    origen: r.__origen,
  }));
  for (const r of d.escalasAdicionales.filter(valida)) {
    const e = escalas.find((x) => x.categoria === s(r, "categoria") && x.desde === s(r, "vigente_desde"));
    if (!e) {
      error(cx, r.__origen.hoja, r.__origen.fila, "vigente_desde", "REFERENCIA_INEXISTENTE", `No hay un tramo de Escalas de la categoría ${s(r, "categoria")} que empiece el ${s(r, "vigente_desde")}`);
      continue;
    }
    const valor = numeroPorTipo(cx, r, s(r, "tipo_valor"));
    if (valor === null) continue;
    e.valores.push({ clave: s(r, "clave")!, descripcion: s(r, "descripcion"), tipo: s(r, "tipo_valor") as ModeloEscala["valores"][number]["tipo"], valor, origen: r.__origen });
  }

  // Conceptos: una fila por versión; nombre y activo tienen que coincidir.
  const conceptos: ModeloConcepto[] = [];
  for (const r of d.conceptos.filter(valida)) {
    const version: ModeloVersion = {
      desde: s(r, "vigente_desde")!,
      hasta: s(r, "vigente_hasta"),
      tipo: s(r, "tipo") as ModeloVersion["tipo"],
      formula: s(r, "formula")!,
      cantidad: s(r, "cantidad"),
      condicion: s(r, "condicion"),
      orden: (r.orden as number | null) ?? 0,
      imprime: (r.imprime_recibo as boolean | null) ?? s(r, "tipo") !== "CONTRIBUCION",
      redondeo: (s(r, "redondeo") ?? "MATEMATICO") as ModeloVersion["redondeo"],
      decimales: (r.decimales as number | null) ?? 2,
      bases: bases(cx, r),
      observaciones: s(r, "observaciones"),
      origen: r.__origen,
    };
    if (version.decimales < 0 || version.decimales > 6) error(cx, r.__origen.hoja, r.__origen.fila, "decimales", "VALOR_INVALIDO", "decimales: de 0 a 6");
    if (version.orden < 0 || version.orden > 100000) error(cx, r.__origen.hoja, r.__origen.fila, "orden", "VALOR_INVALIDO", "orden: de 0 a 100000");
    const nombre = s(r, "nombre")!;
    const activo = (r.activo as boolean | null) ?? true;
    const previo = conceptos.find((c) => c.codigo === s(r, "codigo"));
    if (!previo) conceptos.push({ codigo: s(r, "codigo")!, nombre, activo, versiones: [version], origen: r.__origen });
    else {
      if (previo.nombre !== nombre) error(cx, r.__origen.hoja, r.__origen.fila, "nombre", "VALOR_INVALIDO", `nombre: el concepto ${previo.codigo} se llama "${previo.nombre}" en la fila ${previo.origen!.fila}; todas sus versiones tienen que tener el mismo nombre`);
      if (previo.activo !== activo) error(cx, r.__origen.hoja, r.__origen.fila, "activo", "VALOR_INVALIDO", `activo: el concepto ${previo.codigo} tiene otro valor de "activo" en la fila ${previo.origen!.fila}`);
      previo.versiones.push(version);
    }
  }

  const aplicaciones: ModeloAplicacion[] = d.aplicacion.filter(valida).map((r) => ({
    concepto: s(r, "concepto")!,
    desde: s(r, "vigente_desde")!,
    hasta: s(r, "vigente_hasta"),
    parametros: [],
    origen: r.__origen,
  }));
  for (const r of d.parametrosConcepto.filter(valida)) {
    const delConcepto = aplicaciones.filter((a) => a.concepto === s(r, "concepto"));
    const desde = s(r, "aplica_desde");
    let ap: ModeloAplicacion | undefined;
    if (desde) ap = delConcepto.find((a) => a.desde === desde);
    else if (delConcepto.length === 1) ap = delConcepto[0];
    if (!ap) {
      const motivo = !delConcepto.length
        ? `el concepto ${s(r, "concepto")} no tiene filas en la hoja Aplicacion`
        : desde
          ? `no hay un tramo de Aplicacion del concepto ${s(r, "concepto")} que empiece el ${desde}`
          : `el concepto ${s(r, "concepto")} tiene ${delConcepto.length} tramos en Aplicacion: indicá "aplica_desde"`;
      error(cx, r.__origen.hoja, r.__origen.fila, "aplica_desde", "REFERENCIA_INEXISTENTE", motivo);
      continue;
    }
    if (ap.parametros.some((p) => p.clave === s(r, "clave"))) {
      error(cx, r.__origen.hoja, r.__origen.fila, "clave", "DUPLICADO", `clave: el parámetro ${s(r, "clave")} está repetido para ese concepto y tramo`);
      continue;
    }
    const valor = numeroPorTipo(cx, r, s(r, "tipo"));
    if (valor === null) continue;
    ap.parametros.push({ clave: s(r, "clave")!, tipo: s(r, "tipo") as ModeloAplicacion["parametros"][number]["tipo"], valor, origen: r.__origen });
  }

  const parametrosLegales: ModeloParametroLegal[] = [];
  for (const r of d.parametrosLegales.filter(valida)) {
    const tipo = s(r, "tipo") as ModeloParametroLegal["tipo"];
    let valor: string | null;
    if (tipo === "TEXTO") valor = s(r, "valor");
    else {
      try {
        const crudo = r.valor;
        valor = tipo === "BOOLEANO" && /^(SI|NO|SÍ|VERDADERO|FALSO|TRUE|FALSE)$/i.test(String(crudo)) ? (/^(SI|SÍ|VERDADERO|TRUE)$/i.test(String(crudo)) ? "1" : "0") : numero(crudo);
      } catch (e) {
        error(cx, r.__origen.hoja, r.__origen.fila, "valor", "VALOR_INVALIDO", `valor: ${(e as Error).message}`);
        continue;
      }
    }
    if (valor === null) continue;
    parametrosLegales.push({ clave: s(r, "clave")!, tipo, valor, descripcion: s(r, "descripcion"), fuente: s(r, "fuente"), desde: s(r, "vigente_desde")!, hasta: s(r, "vigente_hasta"), origen: r.__origen });
  }

  return {
    sindicato: sinc ? { codigo: s(sinc, "codigo")!, nombre: s(sinc, "nombre")!, sigla: s(sinc, "sigla"), cuit: s(sinc, "cuit"), origen: sinc.__origen } : null,
    convenio: { codigo: s(c0, "codigo")!, nombre: s(c0, "nombre")!, rubro: s(c0, "rubro"), sindicato: s(c0, "sindicato"), activo: (c0.activo as boolean | null) ?? true, origen: c0.__origen },
    categorias,
    escalas,
    conceptos,
    aplicaciones,
    parametrosLegales,
  };
}
