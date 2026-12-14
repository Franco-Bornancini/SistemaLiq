// T11: GET /tablero (inicio del equipo), sin base de datos. Prisma y los servicios de acceso se simulan;
// lo que se prueba es el alcance por cartera/módulos, el ocultamiento de widgets y el armado de las series.
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  esMiembro: true,
  modulosMiembro: new Set<string>(),
  acceso: new Map<number, unknown>(),
  habilitados: new Map<number, Set<string>>(),
  empresas: [] as { idempresa: number; nmempresa: string; activa: boolean; modalidad: string; grupo: { nmgrupo: string } }[],
  consultas: [] as string[],
  filtros: [] as unknown[],
}));

vi.mock("../middleware/auth.middleware", () => ({
  requireAuth: (req: { usuario?: unknown; headers: Record<string, string> }, _res: unknown, next: () => void) => {
    req.usuario = { idusuario: 7, esSuperadmin: req.headers["x-super"] === "1" };
    next();
  },
}));
vi.mock("../services/permisos.service", () => ({ resolverAccesoEmpresas: async () => mocks.acceso }));
vi.mock("../services/modulos.service", () => ({ modulosActivosDeEmpresas: async () => mocks.habilitados }));
vi.mock("../services/equipo.service", () => ({
  perfilDeEquipo: async () => (mocks.esMiembro ? { idusuario: 7 } : null),
  modulosDeMiembro: async () => mocks.modulosMiembro,
}));
vi.mock("../services/prisma", () => ({
  prisma: {
    empresa: { findMany: async (a: { where: { idempresa: { in: number[] } } }) => { mocks.filtros.push(a.where.idempresa.in); return mocks.empresas.filter((e) => a.where.idempresa.in.includes(e.idempresa)); } },
    // Cada consulta cruda se identifica por su texto y devuelve filas fijas.
    $queryRaw: async (partes: TemplateStringsArray, ...valores: unknown[]) => {
      const sql = partes.join("?");
      mocks.consultas.push(sql);
      const ids = valores.find((v) => Array.isArray(v)) as number[] | undefined;
      const hoy = new Date();
      const actual = { anio: hoy.getUTCFullYear(), mes: hoy.getUTCMonth() + 1 };
      if (sql.includes("FROM legajos")) return ids!.map((idempresa) => ({ idempresa, n: idempresa * 10 }));
      if (sql.includes("COUNT(*) FILTER")) return [{ ...actual, cerradas: 3, abiertas: 2 }];
      if (sql.includes("total_contribuciones)::text")) return [{ ...actual, bruto: "1000.50", contribuciones: "300.25" }];
      if (sql.includes("DISTINCT ON")) return ids!.map((idempresa) => ({ idempresa, anio: 2000, mes: 1 }));
      if (sql.includes("CON_ERROR")) return [{ idempresa: 1, n: 1 }];
      if (sql.includes("GROUP BY n.estado")) return [{ estado: "CARGADA", n: 4 }, { estado: "OBSERVADA", n: 1 }];
      if (sql.includes("GROUP BY n.idempresa")) return [{ idempresa: 2, n: 5 }];
      if (sql.includes("estado IN ('PRELIQUIDADA'")) return [{ idempresa: 1, n: 2 }];
      return [];
    },
  },
}));

import tableroRoutes from "../routes/tablero.routes";
import { ServiceError } from "../utils/errores";
import { ultimosMeses } from "../services/tablero.service";

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use("/tablero", tableroRoutes);
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof ServiceError) return res.status(err.statusCode).json({ error: err.message });
    res.status(500).json({ error: String(err) });
  });
  await new Promise<void>((r) => { server = app.listen(0, () => r()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const empresa = (idempresa: number, extra: Partial<(typeof mocks.empresas)[number]> = {}) => ({ idempresa, nmempresa: `Empresa ${idempresa}`, activa: true, modalidad: "TERCERIZADA", grupo: { nmgrupo: "Grupo A" }, ...extra });
const pedir = (superadmin = false) => fetch(`${base}/tablero`, { headers: superadmin ? { "x-super": "1" } : {} });

beforeEach(() => {
  mocks.esMiembro = true;
  mocks.modulosMiembro = new Set(["LIQUIDACION", "PRESENTISMO", "REPORTES"]);
  mocks.empresas = [empresa(1), empresa(2, { modalidad: "AUTOGESTION" }), empresa(3, { activa: false })];
  mocks.acceso = new Map(mocks.empresas.map((e) => [e.idempresa, {}]));
  const todos = new Set(["LIQUIDACION", "PRESENTISMO", "REPORTES", "IMPORTACION"]);
  mocks.habilitados = new Map(mocks.empresas.map((e) => [e.idempresa, todos]));
  mocks.consultas = [];
  mocks.filtros = [];
});

describe("GET /tablero", () => {
  it("quien no es del equipo recibe 403", async () => {
    mocks.esMiembro = false;
    expect((await pedir()).status).toBe(403);
  });

  it("cuenta solo empresas activas y separa las suspendidas", async () => {
    const t = await (await pedir()).json();
    expect(t.empresas).toEqual({ activas: 2, suspendidas: 1, tercerizadas: 1, autogestion: 1 });
    expect(t.legajos.activos).toBe(30); // empresas 1 y 2, no la suspendida
  });

  it("la empresa «de la casa» (Vetria) no cuenta como cliente en ninguna métrica", async () => {
    mocks.empresas = [empresa(1), empresa(2, { nmempresa: "vetria" })];
    mocks.acceso = new Map(mocks.empresas.map((e) => [e.idempresa, {}]));
    const t = await (await pedir()).json();
    expect(t.empresas.activas).toBe(1);
    expect(t.legajos.porEmpresa.map((e: { idempresa: number }) => e.idempresa)).toEqual([1]);
  });

  it("devuelve series de 6 meses con ceros donde no hay datos y el costo como texto", async () => {
    const t = await (await pedir()).json();
    expect(t.liquidaciones.porPeriodo).toHaveLength(6);
    expect(t.liquidaciones.porPeriodo[5]).toMatchObject({ cerradas: 3, abiertas: 2 });
    expect(t.liquidaciones.porPeriodo[0]).toMatchObject({ cerradas: 0, abiertas: 0 });
    expect(t.costo.porPeriodo[5]).toMatchObject({ bruto: "1000.50", contribuciones: "300.25", costoTotal: "1300.75" });
    expect(t.costo.porPeriodo[0].costoTotal).toBe("0.00");
    expect(t.novedades).toMatchObject({ sinAprobar: 5, porEmpresa: [{ idempresa: 2, cantidad: 5 }] });
  });

  it("oculta (null) los widgets de módulos que el miembro no tiene y no consulta sus datos", async () => {
    mocks.modulosMiembro = new Set(["PRESENTISMO"]);
    const t = await (await pedir()).json();
    expect(t.liquidaciones).toBeNull();
    expect(t.costo).toBeNull();
    expect(t.novedades).not.toBeNull();
    expect(t.legajos).not.toBeNull();
    expect(mocks.consultas.some((s) => s.includes("FROM liquidaciones"))).toBe(false);
    expect(t.atencion.every((a: { conError: number; sinLiquidarAlDia: boolean }) => a.conError === 0 && !a.sinLiquidarAlDia)).toBe(true);
  });

  it("el costo exige REPORTES además de LIQUIDACION", async () => {
    mocks.modulosMiembro = new Set(["LIQUIDACION"]);
    const t = await (await pedir()).json();
    expect(t.liquidaciones).not.toBeNull();
    expect(t.costo).toBeNull();
  });

  it("un módulo que ninguna de sus empresas tiene habilitado también se oculta", async () => {
    mocks.habilitados = new Map(mocks.empresas.map((e) => [e.idempresa, new Set(["PRESENTISMO"])]));
    const t = await (await pedir()).json();
    expect(t.liquidaciones).toBeNull();
    expect(t.costo).toBeNull();
  });

  it("solo toma las empresas de su alcance (lo que resuelve el acceso)", async () => {
    mocks.acceso = new Map([[2, {}]]);
    const t = await (await pedir()).json();
    expect(mocks.filtros[0]).toEqual([2]);
    expect(t.empresas).toMatchObject({ activas: 1, tercerizadas: 0, autogestion: 1 });
  });

  it("sin empresas devuelve el tablero vacío sin consultar", async () => {
    mocks.acceso = new Map();
    const t = await (await pedir()).json();
    expect(t.empresas.activas).toBe(0);
    expect(t.atencion).toEqual([]);
    expect(t.liquidaciones).toBeNull();
    expect(mocks.consultas).toHaveLength(0);
  });

  it("atención: ordena por error, marca sin liquidar al día solo en tercerizadas", async () => {
    const t = await (await pedir()).json();
    expect(t.atencion.map((a: { idempresa: number }) => a.idempresa)).toEqual([1, 2]);
    expect(t.atencion[0]).toMatchObject({ idempresa: 1, conError: 1, sinLiquidarAlDia: true });
    expect(t.atencion[1]).toMatchObject({ idempresa: 2, novedadesSinAprobar: 5, sinLiquidarAlDia: false }); // autogestión
  });

  it("el superadmin ve todos los módulos sin tener perfil de equipo", async () => {
    mocks.esMiembro = false;
    mocks.modulosMiembro = new Set();
    const t = await (await pedir(true)).json();
    expect(t.liquidaciones).not.toBeNull();
    expect(t.costo).not.toBeNull();
  });

  it("no se cachea", async () => {
    expect((await pedir()).headers.get("cache-control")).toBe("no-store");
  });
});

describe("ultimosMeses", () => {
  it("cruza el año hacia atrás", () => {
    expect(ultimosMeses(new Date(Date.UTC(2026, 1, 10)))).toEqual([
      { anio: 2025, mes: 9 }, { anio: 2025, mes: 10 }, { anio: 2025, mes: 11 }, { anio: 2025, mes: 12 }, { anio: 2026, mes: 1 }, { anio: 2026, mes: 2 },
    ]);
  });
});
