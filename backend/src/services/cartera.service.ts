import type { ModalidadEmpresa, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { resolverAccesoEmpresas } from "./permisos.service";
import { modulosActivosDeEmpresas } from "./modulos.service";
import { modulosDeMiembro, perfilDeEquipo } from "./equipo.service";
import { esEmpresaInterna } from "./plataforma";
import { ServiceError } from "../utils/errores";

// Panel de cartera: por empresa, el estado y las señales de actividad. SOLO datos agregados (contadores y
// fechas): nunca nombres, documentos ni importes de empleados. Ver docs/modelo-dos-ramas.md §6.

export interface FilaCartera {
  idempresa: number;
  nmempresa: string;
  idgrupo: number;
  nmgrupo: string;
  modalidad: ModalidadEmpresa;
  activa: boolean;
  modulos: string[];
  usuariosActivos: number;
  ultimoIngreso: Date | null;
  // null = el miembro no tiene el módulo que lo respalda.
  ultimoPeriodoLiquidado: { anio: number; mes: number } | null;
  liquidacionesAbiertas: number | null;
  liquidacionesConError: number | null;
  novedadesSinAprobar: number | null;
}

export async function panelDeCartera(usuario: Usuario, filtros: { idgrupo?: number; modalidad?: ModalidadEmpresa } = {}) {
  let permitidos: Set<string> | null = null; // null = todos los módulos (superadmin)
  if (!usuario.esSuperadmin) {
    if (!(await perfilDeEquipo(usuario.idusuario))) throw new ServiceError("El panel de cartera es del equipo de Vetria", 403);
    permitidos = await modulosDeMiembro(usuario.idusuario);
  }
  const acceso = await resolverAccesoEmpresas(usuario.idusuario, usuario.esSuperadmin);
  const candidatas = acceso.size === 0 ? [] : await prisma.empresa.findMany({
    where: { idempresa: { in: [...acceso.keys()] }, deletedAt: null, ...(filtros.idgrupo ? { idgrupo: filtros.idgrupo } : {}), ...(filtros.modalidad ? { modalidad: filtros.modalidad } : {}) },
    include: { grupo: { select: { nmgrupo: true } } },
    orderBy: [{ idgrupo: "asc" }, { nmempresa: "asc" }],
  });
  // Vetria es la plataforma, no un cliente: una empresa interna (la «de la casa») no figura en la cartera.
  const empresas = candidatas.filter((e) => !esEmpresaInterna(e));
  const ids = empresas.map((e) => e.idempresa);
  if (ids.length === 0) return { empresas: [] as FilaCartera[], totales: totalizar([]) };

  const [modulos, usuarios, ultimo, abiertas, conError, novedades] = await Promise.all([
    modulosActivosDeEmpresas(ids),
    prisma.$queryRaw<{ idempresa: number; n: number; ultimo: Date | null }[]>`
      SELECT x.idempresa, COUNT(DISTINCT x.idusuario)::int AS n, MAX(u.last_sign_in_at) AS ultimo
      FROM (
        SELECT ue.idempresa, ue.idusuario FROM usuario_empresa ue WHERE ue.deleted_at IS NULL AND ue.idempresa = ANY(${ids}::bigint[])
        UNION
        SELECT e.idempresa, ug.idusuario FROM usuario_grupo ug JOIN empresas e ON e.idgrupo = ug.idgrupo AND e.deleted_at IS NULL
        WHERE ug.deleted_at IS NULL AND e.idempresa = ANY(${ids}::bigint[])
      ) x
      JOIN usuarios u ON u.idusuario = x.idusuario AND u.deleted_at IS NULL AND u.activo AND NOT u.es_superadmin
      GROUP BY x.idempresa`,
    prisma.$queryRaw<{ idempresa: number; anio: number; mes: number }[]>`
      SELECT DISTINCT ON (l.idempresa) l.idempresa, p.anio::int AS anio, p.mes::int AS mes
      FROM liquidaciones l JOIN periodos p ON p.idperiodo = l.idperiodo
      WHERE l.estado = 'CERRADA' AND l.idempresa = ANY(${ids}::bigint[])
      ORDER BY l.idempresa, p.anio DESC, p.mes DESC`,
    prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT idempresa, COUNT(*)::int AS n FROM liquidaciones
      WHERE estado IN ('PRELIQUIDADA', 'REABIERTA') AND idempresa = ANY(${ids}::bigint[]) GROUP BY idempresa`,
    prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT l.idempresa, COUNT(DISTINCT l.idliquidacion)::int AS n FROM liquidaciones l
      JOIN liquidacion_legajos ll ON ll.idliquidacion = l.idliquidacion AND ll.estado = 'CON_ERROR'
      WHERE l.estado IN ('PRELIQUIDADA', 'REABIERTA') AND l.idempresa = ANY(${ids}::bigint[]) GROUP BY l.idempresa`,
    prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT n.idempresa, COUNT(*)::int AS n FROM novedades n JOIN periodos p ON p.idperiodo = n.idperiodo
      WHERE n.deleted_at IS NULL AND n.estado <> 'APROBADA' AND p.estado = 'ABIERTO' AND n.idempresa = ANY(${ids}::bigint[]) GROUP BY n.idempresa`,
  ]);

  const por = <T extends { idempresa: number }>(filas: T[]) => new Map(filas.map((f) => [f.idempresa, f]));
  const mUsuarios = por(usuarios), mUltimo = por(ultimo), mAbiertas = por(abiertas), mError = por(conError), mNov = por(novedades);
  const tiene = (...codigos: string[]) => permitidos === null || codigos.some((c) => permitidos!.has(c));

  const filas: FilaCartera[] = empresas.map((e) => {
    const efectivos = [...modulos.get(e.idempresa)!].filter((c) => permitidos === null || permitidos.has(c)).sort();
    const verLiq = tiene("LIQUIDACION");
    const verNov = tiene("PRESENTISMO", "IMPORTACION");
    const u = mUltimo.get(e.idempresa);
    return {
      idempresa: e.idempresa,
      nmempresa: e.nmempresa,
      idgrupo: e.idgrupo,
      nmgrupo: e.grupo.nmgrupo,
      modalidad: e.modalidad,
      activa: e.activa,
      modulos: efectivos,
      usuariosActivos: mUsuarios.get(e.idempresa)?.n ?? 0,
      ultimoIngreso: mUsuarios.get(e.idempresa)?.ultimo ?? null,
      ultimoPeriodoLiquidado: verLiq && u ? { anio: u.anio, mes: u.mes } : null,
      liquidacionesAbiertas: verLiq ? (mAbiertas.get(e.idempresa)?.n ?? 0) : null,
      liquidacionesConError: verLiq ? (mError.get(e.idempresa)?.n ?? 0) : null,
      novedadesSinAprobar: verNov ? (mNov.get(e.idempresa)?.n ?? 0) : null,
    };
  });
  return { empresas: filas, totales: totalizar(filas) };
}

function totalizar(filas: FilaCartera[]) {
  const suma = (f: (x: FilaCartera) => number | null) => filas.reduce((a, x) => a + (f(x) ?? 0), 0);
  return {
    empresas: filas.length,
    tercerizadas: filas.filter((f) => f.modalidad === "TERCERIZADA").length,
    autogestion: filas.filter((f) => f.modalidad === "AUTOGESTION").length,
    liquidacionesAbiertas: suma((f) => f.liquidacionesAbiertas),
    liquidacionesConError: suma((f) => f.liquidacionesConError),
    novedadesSinAprobar: suma((f) => f.novedadesSinAprobar),
  };
}
