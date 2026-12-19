// T9: POST /simulaciones/liquidacion, sin base de datos.
// El catálogo se arma como en comercio-caso-de-oro.test.ts (mismas definiciones que los scripts de carga) y se inyecta
// en lugar de la lectura de Prisma; todo lo demás (zod, ruta, servicio, resolverReglas, calcularLegajo, armarCostoLegajo) es real.
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { ZodError } from "zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatosReglas } from "../motor";
import { CONCEPTOS_COMERCIO } from "../plantillas/comercioConvenio";
import { CONCEPTOS_SISTEMA, PARAMETROS_LEGALES } from "../plantillas/comercioLegal";
import type { DefConcepto } from "../plantillas/tipos";

const convenioComercio = { CONCEPTOS: CONCEPTOS_COMERCIO };
const sistemaLegal = { CONCEPTOS: CONCEPTOS_SISTEMA, PARAMETROS_LEGALES };
const DESDE_TXT = "2026-12-01"; // misma fecha que scripts/carga-comun.ts

const CONV = 130;
const EMP = 1;
const DEFS: DefConcepto[] = [...convenioComercio.CONCEPTOS, ...sistemaLegal.CONCEPTOS];
const BASICO: Record<number, number> = { 1: 1291680, 2: 1351804 }; // ADM-A y VEN-D, diciembre 2026
const idVersion = (i: number) => String(1000 + i);

// vi.hoisted: lo que usan las fábricas de vi.mock tiene que existir antes de los imports.
const mocks = vi.hoisted(() => ({
  convenio: { idconvenio: 130, codigo: "130-75", nmconvenio: "Empleados de Comercio" } as { idconvenio: number; codigo: string; nmconvenio: string } | null,
  categorias: new Map<number, { idcategoria: number; codigo: string; nmcategoria: string; idconvenio: number }>(),
  datos: null as unknown,
  versiones: [] as { idconceptoversion: bigint; observaciones: string | null }[],
  escrituras: 0,
  consultas: [] as string[],
}));

vi.mock("../services/prisma", () => {
  const lectura = (nombre: string, f: (a: never) => unknown) => async (a: never) => { mocks.consultas.push(nombre); return f(a); };
  const escritura = (nombre: string) => async () => { mocks.escrituras++; throw new Error(`escritura inesperada: ${nombre}`); };
  const modelo = (nombre: string, lecturas: Record<string, (a: never) => unknown>) =>
    new Proxy({}, { get: (_t, op: string) => (lecturas[op] ? lectura(`${nombre}.${op}`, lecturas[op]) : escritura(`${nombre}.${op}`)) });
  return {
    prisma: {
      convenio: modelo("convenio", { findFirst: () => mocks.convenio }),
      convenioCategoria: modelo("convenioCategoria", {
        findFirst: ((a: { where: { idcategoria: number; idconvenio: number } }) => {
          const c = mocks.categorias.get(a.where.idcategoria);
          if (!c || c.idconvenio !== a.where.idconvenio) return null;
          const { idconvenio: _omitido, ...conSelect } = c; // como el `select` real
          return conSelect;
        }) as never,
      }),
      conceptoVersion: modelo("conceptoVersion", { findMany: () => mocks.versiones }),
      parametroLegal: modelo("parametroLegal", { findMany: () => sistemaLegal.PARAMETROS_LEGALES.map((p) => ({ clave: p.clave })) }),
    },
  };
});
vi.mock("../liquidacion/calculo", () => ({ cargarDatosReglas: async () => mocks.datos }));
vi.mock("../middleware/permisos.middleware", () => ({
  requireModulo: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  requirePermiso: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

import simulacionesRoutes from "../routes/simulaciones.routes";
import { ServiceError } from "../utils/errores";

function catalogo(opciones: { escalaDesde?: string; sinEscala?: boolean } = {}): DatosReglas {
  return {
    conceptos: DEFS.map((d, i) => ({
      idconcepto: String(i + 1),
      alcance: convenioComercio.CONCEPTOS.includes(d) ? "CONVENIO" : "SISTEMA",
      idconvenio: convenioComercio.CONCEPTOS.includes(d) ? CONV : null,
      idempresa: null,
      codigo: d.codigo,
      activo: d.activo,
      versiones: [{
        idconceptoversion: idVersion(i), vigenteDesde: DESDE_TXT, vigenteHasta: null, descripcion: d.nombre, tipo: d.tipo, formula: d.formula,
        formulaCantidad: d.formulaCantidad ?? null, condicion: d.condicion ?? null, ordenCalculo: d.orden,
        imprimeRecibo: d.imprime ?? d.tipo !== "CONTRIBUCION", modoRedondeo: "MATEMATICO" as const, decimalesRedondeo: 2,
        bases: d.bases.map((base) => ({ base, signo: 1 })), dependencias: [],
      }],
    })),
    convenioConceptos: DEFS.map((d, i) => ({ idconvenio: CONV, idconcepto: String(i + 1), vigenteDesde: DESDE_TXT, vigenteHasta: null, parametros: d.parametros.map((p) => ({ clave: p.clave, valor: p.valorNumerico })) })),
    empresaConceptos: [],
    parametrosLegales: sistemaLegal.PARAMETROS_LEGALES.map((p) => ({ clave: p.clave, vigenteDesde: DESDE_TXT, vigenteHasta: null, valor: p.valor })),
    escalas: opciones.sinEscala ? [] : Object.entries(BASICO).map(([id, basico]) => ({ idcategoria: Number(id), vigenteDesde: opciones.escalaDesde ?? DESDE_TXT, vigenteHasta: null, basico: String(basico), valores: [] })),
  };
}

// ---------------------------------------------------------------------------

let servidor: Server;
let url = "";

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as never as { usuario: unknown }).usuario = { idusuario: 7, esSuperadmin: false }; (req as never as { empresaActiva: unknown }).empresaActiva = { idempresa: EMP }; next(); });
  app.use(simulacionesRoutes);
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ServiceError) return res.status(err.statusCode).json({ error: err.message });
    if (err instanceof ZodError) return res.status(400).json({ error: "Datos inválidos", detalles: err.flatten() });
    res.status(500).json({ error: "Error interno del servidor" });
  });
  servidor = await new Promise<Server>((ok) => { const s = app.listen(0, "127.0.0.1", () => ok(s)); });
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/simulaciones/liquidacion`;
});
afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())));

beforeEach(() => {
  mocks.convenio = { idconvenio: CONV, codigo: "130-75", nmconvenio: "Empleados de Comercio" };
  mocks.categorias = new Map([
    [1, { idcategoria: 1, codigo: "ADM-A", nmcategoria: "Administrativo A", idconvenio: CONV }],
    [2, { idcategoria: 2, codigo: "VEN-D", nmcategoria: "Vendedores D", idconvenio: CONV }],
    [9, { idcategoria: 9, codigo: "OTRO", nmcategoria: "De otro convenio", idconvenio: 999 }],
  ]);
  mocks.datos = catalogo();
  mocks.versiones = DEFS.map((d, i) => ({ idconceptoversion: BigInt(idVersion(i)), observaciones: d.observaciones ?? null }));
  mocks.escrituras = 0;
  mocks.consultas = [];
});

const CASO = { idconvenio: CONV, idcategoria: 1, anios: 10, horasSemanales: 48, anio: 2026, mes: 12 };
async function pedir(cuerpo: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  return { status: r.status, cache: r.headers.get("cache-control"), body: (await r.json()) as Record<string, any> };
}

describe("caso de oro por el endpoint: Administrativo A, 10 años, 48 hs, diciembre 2026", () => {
  it("totales al centavo y costo total 2.152.138,61", async () => {
    const r = await pedir(CASO);
    expect(r.status).toBe(200);
    expect(r.cache).toBe("no-store");
    expect(r.body.fechaReglas).toBe("2026-12-31T00:00:00.000Z");
    expect(r.body.convenio).toEqual({ idconvenio: CONV, codigo: "130-75", nmconvenio: "Empleados de Comercio" });
    expect(r.body.categoria).toEqual({ idcategoria: 1, codigo: "ADM-A", nmcategoria: "Administrativo A" });
    expect(r.body.totales).toEqual({
      remunerativo: "1539252.00", noRemunerativo: "119166.66", descuentos: "306708.30", neto: "1351710.36", contribuciones: "493719.95", costoTotal: "2152138.61",
    });
    expect(r.body.entradas).toMatchObject({ anios_antiguedad: "10", meses_antiguedad: "120", dias_liquidados: "30", horas_semanales: "48", "escala.basico": "1291680" });
  });

  it("items con trazabilidad (fórmula, entradas, bases, importe sin redondear) y bases", async () => {
    const { body } = await pedir(CASO);
    const porCodigo = Object.fromEntries(body.items.map((i: any) => [i.codigo, i]));
    expect(Object.keys(porCodigo)).toHaveLength(23);
    expect(porCodigo["1001"]).toMatchObject({ tipo: "REMUNERATIVO", importe: "1291680.00", imprimeRecibo: true });
    expect(porCodigo["1001"].formula).toBeTruthy();
    expect(porCodigo["1001"].entradas).toBeTypeOf("object");
    expect(porCodigo["1021"]).toMatchObject({ importe: "1833.33", importeSinRedondeo: "1833.333333" }); // 22.000 / 12
    expect(porCodigo["6110"]).toMatchObject({ tipo: "CONTRIBUCION", importe: "237498.49", imprimeRecibo: false });
    expect(porCodigo["6110"].bases).toEqual(expect.any(Array));
    expect(body.items.every((i: any) => typeof i.importe === "string")).toBe(true);
    expect(body.bases).toEqual(expect.arrayContaining([{ codigoBase: "JUBILACION", importe: "1539252.00" }, { codigoBase: "OBRA_SOCIAL", importe: "1658418.66" }]));
  });

  it("costo: igual al de una liquidación real (armarCostoLegajo) y con la apertura por grupo", async () => {
    const { body } = await pedir(CASO);
    expect(body.costo).toMatchObject({ remunerativo: "1539252", noRemunerativo: "119166.66", bruto: "1658418.66", descuentos: "306708.3", neto: "1351710.36", contribuciones: "493719.95", costoTotal: "2152138.61" });
    expect(body.costo.diferencias).toEqual({ descuentos: "0", contribuciones: "0" });
    const g = Object.fromEntries(body.costo.grupos.map((x: any) => [x.clave, [x.trabajador, x.empleador, x.total]]));
    expect(g.SIPA).toEqual(["169317.72", "237498.49", "406816.21"]);
    expect(g.ART).toEqual(["0", "51762.56", "51762.56"]);
    expect(body.costo.detalle).toHaveLength(14); // 5 aportes + 9 contribuciones
  });

  it("avisos: supuestos, parámetros provisorios y ART sin configurar", async () => {
    const { body } = await pedir(CASO);
    expect(body.avisos).toEqual(expect.arrayContaining([expect.stringContaining("mes completo"), expect.stringContaining("detraccion_sipa"), expect.stringContaining("ART de la empresa no está configurada")]));
  });

  it("es determinista y no escribe: solo lecturas", async () => {
    const a = await pedir(CASO);
    const b = await pedir({ ...CASO });
    expect(b.body).toEqual(a.body);
    expect(mocks.escrituras).toBe(0);
    expect(mocks.consultas.length).toBeGreaterThan(0);
    expect(mocks.consultas.every((c) => /\.(findFirst|findMany)$/.test(c))).toBe(true);
  });
});

describe("otros casos", () => {
  it("0 y 25 años (mismos importes que el caso de oro por antigüedad)", async () => {
    const cero = await pedir({ ...CASO, anios: 0 });
    expect(cero.body.totales).toMatchObject({ remunerativo: "1399320.00", noRemunerativo: "108333.34", neto: "1228827.60", contribuciones: "452724.40", costoTotal: "1960377.74" });
    expect(cero.body.items.map((i: any) => i.codigo)).not.toContain("1010");
    const veinticinco = await pedir({ ...CASO, anios: 25 });
    expect(veinticinco.body.totales).toMatchObject({ remunerativo: "1749150.00", noRemunerativo: "135416.66", neto: "1536034.50", contribuciones: "555213.28", costoTotal: "2439779.94" });
  });
  it("otra categoría: Vendedores D, 5 años", async () => {
    const r = await pedir({ ...CASO, idcategoria: 2, anios: 5 });
    expect(r.body.totales).toMatchObject({ remunerativo: "1537677.05", noRemunerativo: "113750.00", neto: "1345323.77", costoTotal: "2144209.05" });
  });
  it("jornada de 24 hs: prorratea y avisa", async () => {
    const r = await pedir({ ...CASO, horasSemanales: 24 });
    expect(r.body.totales).toMatchObject({ remunerativo: "769626.00", noRemunerativo: "59583.34", neto: "675855.18" });
    expect(r.body.avisos).toEqual(expect.arrayContaining([expect.stringContaining("24 hs")]));
  });
});

describe("errores del contrato", () => {
  it("400: rangos, tipos y campos de más, con detalle por campo", async () => {
    for (const malo of [
      { ...CASO, anios: 61 }, { ...CASO, anios: -1 }, { ...CASO, anios: 1.5 }, { ...CASO, horasSemanales: 0 }, { ...CASO, horasSemanales: 49 },
      { ...CASO, mes: 13 }, { ...CASO, mes: 0 }, { ...CASO, idcategoria: "1" }, { ...CASO, extra: true }, { idconvenio: CONV },
    ]) {
      const r = await pedir(malo);
      expect(r.status, JSON.stringify(malo)).toBe(400);
      expect(r.body.detalles).toBeTruthy();
    }
    expect((await pedir({ ...CASO, anios: 61 })).body.detalles.fieldErrors).toHaveProperty("anios");
    expect(mocks.consultas).toEqual([]); // un cuerpo inválido no toca la base
  });
  it("404: convenio inexistente o inactivo, categoría inexistente o de otro convenio", async () => {
    expect((await pedir({ ...CASO, idcategoria: 77 })).status).toBe(404);
    expect((await pedir({ ...CASO, idcategoria: 9 })).status).toBe(404);
    mocks.convenio = null;
    const r = await pedir(CASO);
    expect(r.status).toBe(404);
    expect(r.body.error).toMatch(/Convenio/);
  });
  it("422 SIN_ESCALA: mes sin escala vigente, con mensaje en español", async () => {
    const r = await pedir({ ...CASO, mes: 11 }); // la escala rige desde 2026-12-01
    expect(r.status).toBe(422);
    expect(r.body).toEqual({ error: "No hay escala cargada para Administrativo A en 11/2026", codigo: "SIN_ESCALA" });
    mocks.datos = catalogo({ sinEscala: true });
    expect((await pedir(CASO)).body.codigo).toBe("SIN_ESCALA");
  });
  it("422 con codigo y mensaje del motor (variable inexistente)", async () => {
    const datos = catalogo();
    datos.conceptos[0].versiones[0].formula = "variable_que_no_existe * 2";
    mocks.datos = datos;
    const r = await pedir(CASO);
    expect(r.status).toBe(422);
    expect(r.body.codigo).toEqual(expect.any(String));
    expect(r.body.error).toEqual(expect.any(String));
    expect(mocks.escrituras).toBe(0);
  });
});
