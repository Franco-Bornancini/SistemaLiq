import type PDFDocumentTipo from "pdfkit";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

// pdfkit se carga recién al generar un PDF, nunca al arrancar la app ni al importar las rutas: pdfkit 0.21 usa
// fontkit, que es ESM, y un require() de ESM cae en Node sin esa función (así se caía la API en Vercel).
//
// El import() va dentro de new Function para que NINGÚN compilador (tsc, el de @vercel/node, esbuild) lo
// convierta en require(): se importa la variante ESM de pdfkit por su ruta de archivo. La ruta sale de
// require.resolve("pdfkit") (que además le enseña a Vercel qué archivos incluir en la función); donde no hay
// require, o corre vitest (su contexto vm no admite el import() de new Function, aunque exista require),
// se usa un import() común.
const importarPorUrl = new Function("url", "return import(url)") as (url: string) => Promise<{ default: typeof PDFDocumentTipo }>;

async function cargarPdfkit(): Promise<typeof PDFDocumentTipo> {
  if (typeof require === "function" && !process.env.VITEST) {
    const esm = join(dirname(require.resolve("pdfkit")), "pdfkit.node.mjs");
    return (await importarPorUrl(pathToFileURL(esm).href)).default;
  }
  return ((await import("pdfkit")) as unknown as { default: typeof PDFDocumentTipo }).default;
}

// Recibo de haberes en PDF. Se arma SIEMPRE desde los datos congelados de la
// liquidación (liquidacion_legajos / liquidacion_items), nunca desde las tablas vivas:
// así un recibo emitido se puede volver a generar idéntico aunque después cambien el
// legajo, el convenio o la empresa. pdfkit es JavaScript puro: sin binarios, apto
// para Vercel. Los textos no inventan fórmulas legales: solo datos y firma.

export interface ReciboDatos {
  numero: number | null;
  estado: string;
  tipoLiquidacion: string;
  empresa: { razonSocial: string; cuit: string; domicilio: string | null };
  periodo: { anio: number; mes: number; desde: string; hasta: string };
  fechaPago: string | null;
  legajo: { nrolegajo: number; apellido: string; nombre: string; cuil: string; fechaIngreso: string; tipoDocumento: string; nroDocumento: string };
  condicion: { nmconvenio: string | null; categoria: string | null; puesto: string | null; centroCosto: string | null } | null;
  cuenta: { banco: string | null; ultimos4: string } | null;
  items: Array<{ codigo: string; descripcion: string; tipo: string; cantidad: string | null; importe: string }>;
  totales: { remunerativo: string; noRemunerativo: string; descuentos: string; neto: string };
}

// 1234567.5 -> "1.234.567,50" sin pasar por number (los importes son strings decimales).
export function formatoDinero(valor: string): string {
  const neg = valor.startsWith("-");
  const [ent, dec = ""] = valor.replace("-", "").split(".");
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${miles},${(dec + "00").slice(0, 2)}`;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaAR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function dibujar(doc: PDFKit.PDFDocument, r: ReciboDatos) {
  const izq = 40;
  const ancho = 515;
  let y = 40;

  doc.font("Helvetica-Bold").fontSize(14).text("RECIBO DE HABERES", izq, y, { width: ancho - 140 });
  doc.fontSize(9).font("Helvetica").text(r.numero !== null ? `Recibo Nº ${String(r.numero).padStart(8, "0")}` : "Preliquidación (sin número)", izq + ancho - 140, y + 2, { width: 140, align: "right" });
  if (r.estado === "ANULADO") doc.fillColor("#b91c1c").font("Helvetica-Bold").text("ANULADO", izq + ancho - 140, y + 16, { width: 140, align: "right" }).fillColor("black");
  y += 28;

  doc.rect(izq, y, ancho, 44).stroke();
  doc.font("Helvetica-Bold").fontSize(10).text(r.empresa.razonSocial, izq + 8, y + 6, { width: ancho - 16 });
  doc.font("Helvetica").fontSize(9).text(`CUIT ${r.empresa.cuit.replace(/^(\d{2})(\d{8})(\d)$/, "$1-$2-$3")}${r.empresa.domicilio ? `   ·   ${r.empresa.domicilio}` : ""}`, izq + 8, y + 22, { width: ancho - 16 });
  y += 52;

  const tipo = r.tipoLiquidacion === "ORDINARIA" ? "" : ` (${r.tipoLiquidacion.toLowerCase()})`;
  doc.font("Helvetica-Bold").fontSize(9).text(`Período: ${MESES[r.periodo.mes - 1]} de ${r.periodo.anio}${tipo}`, izq, y);
  doc.font("Helvetica").text(`Fecha de pago: ${r.fechaPago ? fechaAR(r.fechaPago) : "—"}`, izq + 300, y, { width: 215, align: "right" });
  y += 18;

  doc.rect(izq, y, ancho, 58).stroke();
  const c = r.condicion;
  doc.font("Helvetica-Bold").text(`${r.legajo.apellido}, ${r.legajo.nombre}`, izq + 8, y + 6, { width: 300 });
  doc.font("Helvetica").text(`Legajo ${r.legajo.nrolegajo}`, izq + 320, y + 6, { width: ancho - 328, align: "right" });
  doc.text(`CUIL ${r.legajo.cuil.replace(/^(\d{2})(\d{8})(\d)$/, "$1-$2-$3")}   ·   ${r.legajo.tipoDocumento} ${r.legajo.nroDocumento}`, izq + 8, y + 20, { width: ancho - 16 });
  doc.text(`Ingreso: ${fechaAR(r.legajo.fechaIngreso)}${c?.categoria ? `   ·   Categoría: ${c.categoria}` : ""}${c?.puesto ? `   ·   Puesto: ${c.puesto}` : ""}`, izq + 8, y + 32, { width: ancho - 16 });
  doc.text(`${c?.nmconvenio ? `Convenio: ${c.nmconvenio}` : ""}${c?.centroCosto ? `   ·   Centro de costo: ${c.centroCosto}` : ""}`, izq + 8, y + 44, { width: ancho - 16 });
  y += 70;

  // Tabla: Código | Descripción | Cantidad | Haberes remunerativos | No remunerativos | Descuentos
  const cols = [izq, izq + 50, izq + 250, izq + 305, izq + 385, izq + 450];
  const anchos = [48, 198, 53, 78, 63, 65];
  doc.rect(izq, y, ancho, 18).fillAndStroke("#e5e7eb", "black").fillColor("black");
  doc.font("Helvetica-Bold").fontSize(8);
  ["Cód.", "Concepto", "Cant.", "Remunerativo", "No remun.", "Descuentos"].forEach((t, i) => doc.text(t, cols[i] + 3, y + 5, { width: anchos[i] - 4, align: i >= 2 ? "right" : "left" }));
  y += 22;
  doc.font("Helvetica").fontSize(8.5);
  for (const it of r.items) {
    const monto = formatoDinero(it.importe);
    doc.text(it.codigo, cols[0] + 3, y, { width: anchos[0] - 4 });
    doc.text(it.descripcion, cols[1] + 3, y, { width: anchos[1] - 4, ellipsis: true, height: 11 });
    if (it.cantidad) doc.text(it.cantidad, cols[2] + 3, y, { width: anchos[2] - 4, align: "right" });
    const col = it.tipo === "REMUNERATIVO" ? 3 : it.tipo === "NO_REMUNERATIVO" ? 4 : 5;
    doc.text(monto, cols[col] + 3, y, { width: anchos[col] - 4, align: "right" });
    y += 13;
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
  }
  y += 6;
  doc.moveTo(izq, y).lineTo(izq + ancho, y).stroke();
  y += 6;
  doc.font("Helvetica-Bold").fontSize(9).text("Totales", cols[1] + 3, y, { width: 200 });
  doc.text(formatoDinero(r.totales.remunerativo), cols[3] + 3, y, { width: anchos[3] - 4, align: "right" });
  doc.text(formatoDinero(r.totales.noRemunerativo), cols[4] + 3, y, { width: anchos[4] - 4, align: "right" });
  doc.text(formatoDinero(r.totales.descuentos), cols[5] + 3, y, { width: anchos[5] - 4, align: "right" });
  y += 20;
  doc.rect(izq + 300, y, ancho - 300, 24).stroke();
  doc.fontSize(10).text("NETO A COBRAR", izq + 308, y + 7, { width: 100 });
  doc.text(`$ ${formatoDinero(r.totales.neto)}`, izq + 400, y + 7, { width: ancho - 408 - 0, align: "right" });
  y += 40;

  doc.font("Helvetica").fontSize(8.5);
  if (r.cuenta) doc.text(`Acreditado en cuenta${r.cuenta.banco ? ` del ${r.cuenta.banco}` : ""} terminada en ${r.cuenta.ultimos4}.`, izq, y, { width: ancho });
  y += 70;
  doc.moveTo(izq + 20, y).lineTo(izq + 200, y).stroke();
  doc.moveTo(izq + 315, y).lineTo(izq + 495, y).stroke();
  doc.fontSize(8).text("Firma del empleador", izq + 20, y + 4, { width: 180, align: "center" });
  doc.text("Firma del empleado", izq + 315, y + 4, { width: 180, align: "center" });
}

export async function generarPdf(recibos: ReciboDatos[]): Promise<Buffer> {
  const PDFDocument = await cargarPdfkit();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: "Recibo de haberes", Producer: "VETRIA" }, compress: true });
    const partes: Buffer[] = [];
    doc.on("data", (b: Buffer) => partes.push(b));
    doc.on("end", () => resolve(Buffer.concat(partes)));
    doc.on("error", reject);
    recibos.forEach((r, i) => {
      if (i > 0) doc.addPage();
      dibujar(doc, r);
    });
    doc.end();
  });
}
