import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { resolverAccesoEmpresas } from "./permisos.service";
import { modulosActivosDeEmpresas } from "./modulos.service";
import { modulosDeMiembro, perfilDeEquipo } from "./equipo.service";
import { esEmpresaInterna } from "./plataforma";
import { ServiceError } from "../utils/errores";

// Tablero de inicio del equipo de Vetria: métricas agregadas de las empresas ACTIVAS de la cartera del miembro
// (el superadmin ve todas; `TODAS_LECTURA` suma las demás, como el panel de cartera). Solo contadores e importes
// totales por período: nunca nombres, documentos ni importes de personas.
//
// Cada widget llega `null` cuando el miembro no tiene el módulo que lo respalda (o ninguna de sus empresas lo
// tiene habilitado): el frontend lo OCULTA, no lo muestra bloqueado.

const MESES_SERIE = 6;

export interface Periodo { anio: number; mes: number }
export interface TableroEmpresa { idempresa: number; nmempresa: string; nmgrupo: string }

export interface Tablero {
  generadoAt: string;
  empresas: { activas: number; suspendidas: number; tercerizadas: number; autogestion: number };
  legajos: { activos: number; porEmpresa: (TableroEmpresa & { activos: number })[] } | null;
  liquidaciones: {
    abiertas: number;
    conError: number;
    porPeriodo: (Periodo & { cerradas: number; abiertas: number })[];
  } | null;
  costo: {
    porPeriodo: (Periodo & { bruto: string; contribuciones: string; costoTotal: string })[];
  } | null;
  novedades: {
    sinAprobar: number;
    porEstado: { estado: string; cantidad: number }[];
    porEmpresa: (TableroEmpresa & { cantidad: number })[];
  } | null;
  /** Empresas con algo para resolver, de más a menos urgente (máx. 8). Cada motivo solo aparece si el miembro tiene el módulo. */
  atencion: {
    idempresa: number;
    nmempresa: string;
    nmgrupo: string;
    conError: number;
    novedadesSinAprobar: number;
    sinLiquidarAlDia: boolean;
  }[];
}

/** Los últimos `n` meses, del más viejo al actual. */
export function ultimosMeses(hoy: Date, n = MESES_SERIE): Periodo[] {
  const salida: Periodo[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - i, 1));
    salida.push({ anio: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 });
  }
  return salida;
}

const ord = (p: Periodo) => p.anio * 12 + p.mes;
const sumaTexto = (a: string, b: string) => (Number(a) + Number(b)).toFixed(2);

export async function tableroDeInicio(usuario: Usuario, hoy: Date = new Date()): Promise<Tablero> {
  let permitidos: Set<string> | null = null; // null = todos los módulos (superadmin)
  if (!usuario.esSuperadmin) {
    if (!(await perfilDeEquipo(usuario.idusuario))) throw new ServiceError("El tablero de inicio es del equipo de Vetria", 403);
    permitidos = await modulosDeMiembro(usuario.idusuario);
  }
  const acceso = await resolverAccesoEmpresas(usuario.idusuario, usuario.esSuperadmin);
  const conInternas = acceso.size === 0 ? [] : await prisma.empresa.findMany({
    where: { idempresa: { in: [...acceso.keys()] }, deletedAt: null },
    include: { grupo: { select: { nmgrupo: true } } },
    orderBy: [{ nmempresa: "asc" }],
  });
  // Vetria es la plataforma, no un cliente: las empresas internas no suman a ninguna métrica.
  const todas = conInternas.filter((e) => !esEmpresaInterna(e));
  const empresas = todas.filter((e) => e.activa);
  const vacio: Tablero = {
    generadoAt: hoy.toISOString(),
    empresas: {
      activas: empresas.length,
      suspendidas: todas.length - empresas.length,
      tercerizadas: empresas.filter((e) => e.modalidad === "TERCERIZADA").length,
      autogestion: empresas.filter((e) => e.modalidad === "AUTOGESTION").length,
    },
    legajos: null, liquidaciones: null, costo: null, novedades: null, atencion: [],
  };
  if (empresas.length === 0) return vacio;

  const ids = empresas.map((e) => e.idempresa);
  const habilitados = await modulosActivosDeEmpresas(ids);
  // Empresas en las que el miembro tiene ese módulo (todos los listados) habilitado.
  const conModulo = (...codigos: string[]) =>
    empresas.filter((e) => codigos.every((c) => (permitidos === null || permitidos.has(c)) && habilitados.get(e.idempresa)?.has(c))).map((e) => e.idempresa);
  const conAlguno = (...codigos: string[]) =>
    empresas.filter((e) => codigos.some((c) => (permitidos === null || permitidos.has(c)) && habilitados.get(e.idempresa)?.has(c))).map((e) => e.idempresa);

  const idsLiq = conModulo("LIQUIDACION");
  const idsCosto = conModulo("LIQUIDACION", "REPORTES");
  const idsNov = conAlguno("PRESENTISMO", "IMPORTACION");
  const idsLegajos = conAlguno("LIQUIDACION", "PRESENTISMO", "IMPORTACION");
  const meses = ultimosMeses(hoy);
  const desde = ord(meses[0]);
  const hasta = ord(meses[meses.length - 1]);
  const info = new Map(empresas.map((e) => [e.idempresa, { idempresa: e.idempresa, nmempresa: e.nmempresa, nmgrupo: e.grupo.nmgrupo }]));
  const nombre = (id: number): TableroEmpresa => info.get(id)!;

  const [legajos, liqPorMes, liqAbiertas, liqConError, costos, ultimoCerrado, novEstado, novEmpresa] = await Promise.all([
    idsLegajos.length === 0 ? [] : prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT idempresa, COUNT(*)::int AS n FROM legajos
      WHERE deleted_at IS NULL AND fecha_egreso IS NULL AND idempresa = ANY(${idsLegajos}::bigint[]) GROUP BY idempresa`,
    idsLiq.length === 0 ? [] : prisma.$queryRaw<{ anio: number; mes: number; cerradas: number; abiertas: number }[]>`
      SELECT p.anio::int AS anio, p.mes::int AS mes,
             COUNT(*) FILTER (WHERE l.estado = 'CERRADA')::int AS cerradas,
             COUNT(*) FILTER (WHERE l.estado IN ('PRELIQUIDADA', 'REABIERTA'))::int AS abiertas
      FROM liquidaciones l JOIN periodos p ON p.idperiodo = l.idperiodo
      WHERE l.idempresa = ANY(${idsLiq}::bigint[]) AND l.estado <> 'ANULADA' AND (p.anio * 12 + p.mes) BETWEEN ${desde} AND ${hasta}
      GROUP BY p.anio, p.mes`,
    idsLiq.length === 0 ? [] : prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT idempresa, COUNT(*)::int AS n FROM liquidaciones
      WHERE estado IN ('PRELIQUIDADA', 'REABIERTA') AND idempresa = ANY(${idsLiq}::bigint[]) GROUP BY idempresa`,
    idsLiq.length === 0 ? [] : prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT l.idempresa, COUNT(DISTINCT l.idliquidacion)::int AS n FROM liquidaciones l
      JOIN liquidacion_legajos ll ON ll.idliquidacion = l.idliquidacion AND ll.estado = 'CON_ERROR'
      WHERE l.estado IN ('PRELIQUIDADA', 'REABIERTA') AND l.idempresa = ANY(${idsLiq}::bigint[]) GROUP BY l.idempresa`,
    idsCosto.length === 0 ? [] : prisma.$queryRaw<{ anio: number; mes: number; bruto: string; contribuciones: string }[]>`
      SELECT p.anio::int AS anio, p.mes::int AS mes,
             SUM(ll.total_remunerativo + ll.total_no_remunerativo)::text AS bruto,
             SUM(ll.total_contribuciones)::text AS contribuciones
      FROM liquidaciones l
      JOIN periodos p ON p.idperiodo = l.idperiodo
      JOIN liquidacion_legajos ll ON ll.idliquidacion = l.idliquidacion AND ll.estado = 'CALCULADO'
      WHERE l.estado = 'CERRADA' AND l.idempresa = ANY(${idsCosto}::bigint[]) AND (p.anio * 12 + p.mes) BETWEEN ${desde} AND ${hasta}
      GROUP BY p.anio, p.mes`,
    idsLiq.length === 0 ? [] : prisma.$queryRaw<{ idempresa: number; anio: number; mes: number }[]>`
      SELECT DISTINCT ON (l.idempresa) l.idempresa, p.anio::int AS anio, p.mes::int AS mes
      FROM liquidaciones l JOIN periodos p ON p.idperiodo = l.idperiodo
      WHERE l.estado = 'CERRADA' AND l.idempresa = ANY(${idsLiq}::bigint[])
      ORDER BY l.idempresa, p.anio DESC, p.mes DESC`,
    idsNov.length === 0 ? [] : prisma.$queryRaw<{ estado: string; n: number }[]>`
      SELECT n.estado::text AS estado, COUNT(*)::int AS n FROM novedades n JOIN periodos p ON p.idperiodo = n.idperiodo
      WHERE n.deleted_at IS NULL AND n.estado <> 'APROBADA' AND p.estado = 'ABIERTO' AND n.idempresa = ANY(${idsNov}::bigint[]) GROUP BY n.estado`,
    idsNov.length === 0 ? [] : prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT n.idempresa, COUNT(*)::int AS n FROM novedades n JOIN periodos p ON p.idperiodo = n.idperiodo
      WHERE n.deleted_at IS NULL AND n.estado <> 'APROBADA' AND p.estado = 'ABIERTO' AND n.idempresa = ANY(${idsNov}::bigint[]) GROUP BY n.idempresa`,
  ]);

  const top = <T extends { idempresa: number }>(filas: T[], valor: (f: T) => number) =>
    [...filas].filter((f) => valor(f) > 0).sort((a, b) => valor(b) - valor(a) || nombre(a.idempresa).nmempresa.localeCompare(nombre(b.idempresa).nmempresa, "es")).slice(0, 5);
  const suma = (filas: { n: number }[]) => filas.reduce((a, f) => a + f.n, 0);
  const porMes = <T extends Periodo>(filas: T[]) => new Map(filas.map((f) => [ord(f), f]));

  const tablero: Tablero = { ...vacio };
  if (idsLegajos.length > 0) {
    tablero.legajos = { activos: suma(legajos), porEmpresa: top(legajos, (f) => f.n).map((f) => ({ ...nombre(f.idempresa), activos: f.n })) };
  }
  if (idsLiq.length > 0) {
    const m = porMes(liqPorMes);
    tablero.liquidaciones = {
      abiertas: suma(liqAbiertas),
      conError: suma(liqConError),
      porPeriodo: meses.map((p) => ({ ...p, cerradas: m.get(ord(p))?.cerradas ?? 0, abiertas: m.get(ord(p))?.abiertas ?? 0 })),
    };
  }
  if (idsCosto.length > 0) {
    const m = porMes(costos);
    tablero.costo = {
      porPeriodo: meses.map((p) => {
        const c = m.get(ord(p));
        const bruto = c?.bruto ?? "0", contribuciones = c?.contribuciones ?? "0";
        return { ...p, bruto: Number(bruto).toFixed(2), contribuciones: Number(contribuciones).toFixed(2), costoTotal: sumaTexto(bruto, contribuciones) };
      }),
    };
  }
  if (idsNov.length > 0) {
    tablero.novedades = {
      sinAprobar: suma(novEstado),
      porEstado: novEstado.map((f) => ({ estado: f.estado, cantidad: f.n })).sort((a, b) => b.cantidad - a.cantidad),
      porEmpresa: top(novEmpresa, (f) => f.n).map((f) => ({ ...nombre(f.idempresa), cantidad: f.n })),
    };
  }

  // Atención: "al día" = último período cerrado al menos el mes anterior (solo tercerizadas: las liquida Vetria).
  const mesAnterior = ord(meses[meses.length - 1]) - 1;
  const mError = new Map(liqConError.map((f) => [f.idempresa, f.n]));
  const mNov = new Map(novEmpresa.map((f) => [f.idempresa, f.n]));
  const mUltimo = new Map(ultimoCerrado.map((f) => [f.idempresa, ord(f)]));
  const setLiq = new Set(idsLiq);
  tablero.atencion = empresas
    .map((e) => {
      const conError = mError.get(e.idempresa) ?? 0;
      const novedadesSinAprobar = mNov.get(e.idempresa) ?? 0;
      const sinLiquidarAlDia = e.modalidad === "TERCERIZADA" && setLiq.has(e.idempresa) && (mUltimo.get(e.idempresa) ?? 0) < mesAnterior;
      return { ...nombre(e.idempresa), conError, novedadesSinAprobar, sinLiquidarAlDia };
    })
    .filter((f) => f.conError > 0 || f.novedadesSinAprobar > 0 || f.sinLiquidarAlDia)
    .sort((a, b) => b.conError - a.conError || Number(b.sinLiquidarAlDia) - Number(a.sinLiquidarAlDia) || b.novedadesSinAprobar - a.novedadesSinAprobar || a.nmempresa.localeCompare(b.nmempresa, "es"))
    .slice(0, 8);
  return tablero;
}
