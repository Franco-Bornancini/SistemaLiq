import { describe, expect, it } from "vitest";
import { formatoDinero, generarPdf, type ReciboDatos } from "../liquidacion/reciboPdf";

describe("formatoDinero", () => {
  const casos: Array<[string, string]> = [
    ["0", "0,00"],
    ["5", "5,00"],
    ["1234567.5", "1.234.567,50"],
    ["1110000", "1.110.000,00"],
    ["999.99", "999,99"],
    ["1000", "1.000,00"],
    ["-50000.5", "-50.000,50"],
    ["0.07", "0,07"],
  ];
  for (const [entrada, esperado] of casos) it(`${entrada} -> ${esperado}`, () => expect(formatoDinero(entrada)).toBe(esperado));
});

const base: ReciboDatos = {
  numero: 7,
  estado: "GENERADO",
  tipoLiquidacion: "ORDINARIA",
  empresa: { razonSocial: "Empresa Demo S.A.", cuit: "30000000017", domicilio: "Calle 123" },
  periodo: { anio: 2026, mes: 10, desde: "2026-10-01", hasta: "2026-10-31" },
  fechaPago: "2026-11-05",
  legajo: { nrolegajo: 1, apellido: "Pérez", nombre: "Juan", cuil: "20111111112", fechaIngreso: "2015-03-01", tipoDocumento: "DNI", nroDocumento: "11111111" },
  condicion: { nmconvenio: "Convenio demo", categoria: "Conductor", puesto: null, centroCosto: "OPE Operaciones" },
  cuenta: { banco: "Banco Demo", ultimos4: "1234" },
  items: [
    { codigo: "0010", descripcion: "Sueldo básico", tipo: "REMUNERATIVO", cantidad: null, importe: "1000000" },
    { codigo: "0100", descripcion: "Viáticos", tipo: "NO_REMUNERATIVO", cantidad: "22", importe: "110000" },
    { codigo: "5010", descripcion: "Aporte", tipo: "APORTE", cantidad: null, importe: "55500" },
  ],
  totales: { remunerativo: "1000000", noRemunerativo: "110000", descuentos: "55500", neto: "1054500" },
};

describe("generarPdf", () => {
  it("genera un PDF válido", async () => {
    const pdf = await generarPdf([base]);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.subarray(-6).toString()).toContain("%%EOF");
    expect(pdf.length).toBeGreaterThan(1000);
  });
  it("un lote genera una página por recibo", async () => {
    const uno = (await generarPdf([base])).toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
    const tres = (await generarPdf([base, { ...base, numero: 8 }, { ...base, numero: 9 }])).toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(uno).toBe(1);
    expect(tres).toBe(3);
  });
  it("es determinista con el mismo contenido (salvo la fecha de creación)", async () => {
    const quitar = (b: Buffer) => b.toString("latin1").replace(/\/CreationDate \([^)]*\)/, "").replace(/\/ID \[[^\]]*\]/, "");
    expect(quitar(await generarPdf([base]))).toBe(quitar(await generarPdf([base])));
  });
  it("tolera una preliquidación sin número, un recibo anulado y muchos conceptos", async () => {
    await expect(generarPdf([{ ...base, numero: null }])).resolves.toBeInstanceOf(Buffer);
    await expect(generarPdf([{ ...base, estado: "ANULADO" }])).resolves.toBeInstanceOf(Buffer);
    const muchos = Array.from({ length: 80 }, (_, i) => ({ codigo: String(1000 + i), descripcion: `Concepto ${i}`, tipo: "REMUNERATIVO", cantidad: null, importe: "100" }));
    const pdf = await generarPdf([{ ...base, items: muchos }]);
    expect((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
  });
});
