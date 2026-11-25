import ExcelJS from "exceljs";
import { parse as parseCsv } from "csv-parse/sync";
import { ServiceError } from "../utils/errores";

// Lectura de planillas subidas por los clientes. Es la frontera con archivos que no
// controlamos: se acota tamaño, filas y columnas, y se mira el contenido real (no la
// extensión) antes de abrirlo. Funciones sin acceso a la base.

export const LIMITES = {
  bytes: 5 * 1024 * 1024, // archivo subido
  bytesDescomprimidos: 60 * 1024 * 1024, // un .xlsx es un zip: se corta una bomba de compresión
  filas: 5000,
  columnas: 60,
};

export interface Planilla {
  formato: "XLSX" | "CSV";
  encabezados: string[];
  // fila = número de fila en el archivo (1 = primera), para citarla en los errores.
  filas: Array<{ fila: number; celdas: Record<string, unknown> }>;
}

const lanzar = (m: string) => new ServiceError(m, 400);

// Suma los tamaños descomprimidos declarados en el directorio central del zip, sin
// descomprimir nada. Si el zip miente, exceljs igual lo acota por filas.
export function tamanioDescomprimido(buf: Buffer): number {
  const eocdSig = 0x06054b50;
  let i = buf.length - 22;
  const minimo = Math.max(0, buf.length - 22 - 65535);
  while (i >= minimo && buf.readUInt32LE(i) !== eocdSig) i--;
  if (i < minimo) throw lanzar("El archivo .xlsx está dañado");
  const entradas = buf.readUInt16LE(i + 10);
  let off = buf.readUInt32LE(i + 16);
  let total = 0;
  for (let k = 0; k < entradas; k++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== 0x02014b50) throw lanzar("El archivo .xlsx está dañado");
    total += buf.readUInt32LE(off + 24);
    off += 46 + buf.readUInt16LE(off + 28) + buf.readUInt16LE(off + 30) + buf.readUInt16LE(off + 32);
  }
  return total;
}

const esZip = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

function valorCelda(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    // Fórmulas (resultado), texto enriquecido e hipervínculos.
    if ("result" in v) return valorCelda((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("");
    if ("text" in v) return (v as ExcelJS.CellHyperlinkValue).text;
    if ("error" in v) throw lanzar("La planilla tiene celdas con error (#REF!, #N/A...): corregilas antes de importar");
  }
  return v;
}

function armar(formato: Planilla["formato"], matriz: unknown[][], filaEncabezado: number): Planilla {
  if (matriz.length < filaEncabezado) throw lanzar(`La planilla no tiene la fila de encabezados (fila ${filaEncabezado})`);
  const cab = matriz[filaEncabezado - 1].map((c) => (c === null || c === undefined ? "" : String(c).trim()));
  while (cab.length && cab[cab.length - 1] === "") cab.pop();
  if (cab.length === 0) throw lanzar("La fila de encabezados está vacía");
  if (cab.length > LIMITES.columnas) throw lanzar(`La planilla tiene más de ${LIMITES.columnas} columnas`);
  const vistos = new Set<string>();
  for (const c of cab) {
    if (c === "") throw lanzar("Hay una columna sin encabezado entre las columnas con datos");
    const k = c.toLowerCase();
    if (vistos.has(k)) throw lanzar(`El encabezado "${c}" está repetido`);
    vistos.add(k);
  }
  const filas: Planilla["filas"] = [];
  for (let r = filaEncabezado; r < matriz.length; r++) {
    const fila = matriz[r];
    if (fila.every((c) => c === null || c === undefined || String(c).trim() === "")) continue; // fila vacía
    if (filas.length >= LIMITES.filas) throw lanzar(`La planilla supera el máximo de ${LIMITES.filas} filas: dividila en partes`);
    filas.push({ fila: r + 1, celdas: Object.fromEntries(cab.map((c, i) => [c, fila[i] ?? null])) });
  }
  if (filas.length === 0) throw lanzar("La planilla no tiene filas de datos");
  return { formato, encabezados: cab, filas };
}

export async function leerPlanilla(buf: Buffer, nombre: string, opts: { hoja?: string | null; filaEncabezado?: number } = {}): Promise<Planilla> {
  const filaEncabezado = opts.filaEncabezado ?? 1;
  if (buf.length === 0) throw lanzar("El archivo está vacío");
  if (buf.length > LIMITES.bytes) throw lanzar(`El archivo supera los ${LIMITES.bytes / 1024 / 1024} MB`);

  if (esZip(buf)) {
    if (!/\.xlsx$/i.test(nombre)) throw lanzar("Solo se aceptan archivos .xlsx o .csv");
    if (tamanioDescomprimido(buf) > LIMITES.bytesDescomprimidos) throw lanzar("El archivo descomprimido es demasiado grande");
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    } catch {
      throw lanzar("No se pudo leer el archivo .xlsx (¿está dañado o protegido con contraseña?)");
    }
    const hoja = opts.hoja ? wb.getWorksheet(opts.hoja) : wb.worksheets[0];
    if (!hoja) throw lanzar(opts.hoja ? `El archivo no tiene la hoja "${opts.hoja}"` : "El archivo no tiene hojas");
    if (hoja.rowCount > LIMITES.filas + filaEncabezado + 200) throw lanzar(`La planilla supera el máximo de ${LIMITES.filas} filas: dividila en partes`);
    const matriz: unknown[][] = [];
    hoja.eachRow({ includeEmpty: true }, (row, n) => {
      const celdas: unknown[] = [];
      for (let c = 1; c <= Math.min(row.cellCount, LIMITES.columnas + 5); c++) celdas.push(valorCelda(row.getCell(c).value));
      matriz[n - 1] = celdas;
    });
    for (let i = 0; i < matriz.length; i++) matriz[i] ??= [];
    return armar("XLSX", matriz, filaEncabezado);
  }

  if (!/\.csv$/i.test(nombre)) throw lanzar("Solo se aceptan archivos .xlsx o .csv");
  if (buf.includes(0)) throw lanzar("El archivo no es un CSV de texto");
  let texto = buf.toString("utf8");
  if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
  // Separador: el que más aparece en la primera línea (Excel en español exporta con ';').
  const primera = texto.split(/\r?\n/, 1)[0] ?? "";
  const delimitador = [";", ",", "\t"].map((d) => [d, primera.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  try {
    const matriz = parseCsv(texto, { delimiter: delimitador, relax_column_count: true, skip_empty_lines: false, bom: true }) as string[][];
    return armar("CSV", matriz, filaEncabezado);
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    throw lanzar(`No se pudo leer el CSV: ${(e as Error).message}`);
  }
}
