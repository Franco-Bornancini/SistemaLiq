import type { ModalidadEmpresa, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { resolverAccesoEmpresas } from "./permisos.service";
import { modulosActivosDeEmpresas } from "./modulos.service";
import { modulosDeMiembro, perfilDeEquipo } from "./equipo.service";
import { esEmpresaInterna } from "./plataforma";
import { ServiceError } from "../utils/errores";

// Panel de cartera: por empresa, el estado y las señales de actividad. SOLO datos agregados (contadores y
// fechas): nunca nombres, documentos ni importes de empleados. Ver docs/modelo-dos-ramas.md §6.

// Etapa de avance de una empresa, derivada de lo operativo de la puesta en marcha (legajos, período, novedades,
// liquidación). Solo con contadores: no ejecuta fórmulas. Ver docs/equipo-vetria-y-cartera.md §4.
export type EtapaCartera = "SIN_LEGAJOS" | "SIN_PERIODO" | "CON_ERRORES" | "NOVEDADES" | "LIQUIDANDO" | "LISTA_PARA_LIQUIDAR" | "AL_DIA";

export interface FilaCartera {
  idempresa: number;
  nmempresa: string;
  idgrupo: number;
  nmgrupo: string;
  modalidad: ModalidadEmpresa;
  activa: boolean;
  modulos: string[];
  // La mira por el alcance «todas las empresas»: no está en su cartera.
  fueraDeCartera: boolean;
  usuariosActivos: number;
  ultimoIngreso: Date | null;
  // null = el miembro no tiene un módulo que respalde el dato.
  legajosActivos: number | null;
  periodoAbierto: { anio: number; mes: number } | null;
  etapa: EtapaCartera | null;
  // Tercerizada con legajos cuyo último período cerrado es anterior al mes pasado (la liquida Vetria).
  atrasada: boolean;
  // null = el miembro no tiene el módulo que lo respalda.
  ultimoPeriodoLiquidado: { anio: number; mes: number } | null;
  liquidacionesAbiertas: number | null;
  liquidacionesConError: number | null;
  novedadesSinAprobar: number | null;
}

// Qué empresas puede SEGUIR el usuario (tablero de inicio y panel de cartera) y con qué módulos. Se resuelve en el
// servidor según `vistaSeguimiento` del miembro (docs/equipo-vetria-y-cartera.md §3): el superadmin ve todas;
// NINGUNA = 403; ASIGNADAS = solo su cartera; TODAS = todo lo que su alcance deja mirar.
export async function alcanceDeSeguimiento(usuario: Usuario): Promise<{ acceso: Map<number, number>; fuera: Set<number>; permitidos: Set<string> | null }> {
  if (usuario.esSuperadmin) return { acceso: await resolverAccesoEmpresas(usuario.idusuario, true), fuera: new Set(), permitidos: null };
  const perfil = await perfilDeEquipo(usuario.idusuario);
  if (!perfil) throw new ServiceError("El seguimiento de la cartera es del equipo de Vetria", 403);
  if (perfil.vistaSeguimiento === "NINGUNA") throw new ServiceError("No tenés habilitado el seguimiento de la cartera", 403);
  const propias = await resolverAccesoEmpresas(usuario.idusuario, false, { soloCartera: true });
  if (perfil.vistaSeguimiento === "ASIGNADAS") return { acceso: propias, fuera: new Set(), permitidos: await modulosDeMiembro(usuario.idusuario) };
  const todas = await resolverAccesoEmpresas(usuario.idusuario, false);
  return { acceso: todas, fuera: new Set([...todas.keys()].filter((id) => !propias.has(id))), permitidos: await modulosDeMiembro(usuario.idusuario) };
}

const ord = (anio: number, mes: number) => anio * 12 + mes;

export async function panelDeCartera(usuario: Usuario, filtros: { idgrupo?: number; modalidad?: ModalidadEmpresa } = {}, hoy: Date = new Date()) {
  const { acceso, fuera, permitidos } = await alcanceDeSeguimiento(usuario);
  const candidatas = acceso.size === 0 ? [] : await prisma.empresa.findMany({
    where: { idempresa: { in: [...acceso.keys()] }, deletedAt: null, ...(filtros.idgrupo ? { idgrupo: filtros.idgrupo } : {}), ...(filtros.modalidad ? { modalidad: filtros.modalidad } : {}) },
    include: { grupo: { select: { nmgrupo: true } } },
    orderBy: [{ idgrupo: "asc" }, { nmempresa: "asc" }],
  });
  // Vetria es la plataforma, no un cliente: una empresa interna (la «de la casa») no figura en la cartera.
  const empresas = candidatas.filter((e) => !esEmpresaInterna(e));
  const ids = empresas.map((e) => e.idempresa);
  if (ids.length === 0) return { empresas: [] as FilaCartera[], totales: totalizar([]) };

  const [modulos, usuarios, ultimo, abiertas, conError, novedades, legajos, periodos] = await Promise.all([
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
    prisma.$queryRaw<{ idempresa: number; n: number }[]>`
      SELECT idempresa, COUNT(*)::int AS n FROM legajos
      WHERE deleted_at IS NULL AND fecha_egreso IS NULL AND idempresa = ANY(${ids}::bigint[]) GROUP BY idempresa`,
    prisma.$queryRaw<{ idempresa: number; anio: number; mes: number }[]>`
      SELECT DISTINCT ON (idempresa) idempresa, anio::int AS anio, mes::int AS mes FROM periodos
      WHERE estado = 'ABIERTO' AND tipo = 'MENSUAL' AND idempresa = ANY(${ids}::bigint[])
      ORDER BY idempresa, anio DESC, mes DESC`,
  ]);

  const por = <T extends { idempresa: number }>(filas: T[]) => new Map(filas.map((f) => [f.idempresa, f]));
  const mUsuarios = por(usuarios), mUltimo = por(ultimo), mAbiertas = por(abiertas), mError = por(conError), mNov = por(novedades), mLeg = por(legajos), mPer = por(periodos);
  const mesAnterior = ord(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1) - 1;
  const tiene = (...codigos: string[]) => permitidos === null || codigos.some((c) => permitidos!.has(c));

  const filas: FilaCartera[] = empresas.map((e) => {
    const efectivos = [...modulos.get(e.idempresa)!].filter((c) => permitidos === null || permitidos.has(c)).sort();
    const habilitado = (...codigos: string[]) => codigos.some((c) => efectivos.includes(c));
    const verLiq = habilitado("LIQUIDACION") && tiene("LIQUIDACION");
    const verNov = tiene("PRESENTISMO", "IMPORTACION");
    const verLeg = tiene("LIQUIDACION", "PRESENTISMO", "IMPORTACION");
    const u = mUltimo.get(e.idempresa);
    const legajosActivos = verLeg ? (mLeg.get(e.idempresa)?.n ?? 0) : null;
    const abiertasN = verLiq ? (mAbiertas.get(e.idempresa)?.n ?? 0) : null;
    const errorN = verLiq ? (mError.get(e.idempresa)?.n ?? 0) : null;
    const novN = verNov ? (mNov.get(e.idempresa)?.n ?? 0) : null;
    const per = mPer.get(e.idempresa);
    const alDia = !!u && ord(u.anio, u.mes) >= mesAnterior;
    // Prioridad: lo que traba primero. Sin módulo que respalde el dato, la etapa no se infiere de él.
    let etapa: EtapaCartera | null = null;
    if (legajosActivos !== null) {
      if (legajosActivos === 0) etapa = "SIN_LEGAJOS";
      else if (verLiq && (errorN ?? 0) > 0) etapa = "CON_ERRORES";
      else if ((novN ?? 0) > 0) etapa = "NOVEDADES";
      else if (verLiq && (abiertasN ?? 0) > 0) etapa = "LIQUIDANDO";
      else if (per && verLiq) etapa = "LISTA_PARA_LIQUIDAR";
      else if (!per && !alDia) etapa = "SIN_PERIODO";
      else etapa = verLiq ? "AL_DIA" : null;
    }
    return {
      idempresa: e.idempresa,
      nmempresa: e.nmempresa,
      idgrupo: e.idgrupo,
      nmgrupo: e.grupo.nmgrupo,
      modalidad: e.modalidad,
      activa: e.activa,
      modulos: efectivos,
      fueraDeCartera: fuera.has(e.idempresa),
      usuariosActivos: mUsuarios.get(e.idempresa)?.n ?? 0,
      ultimoIngreso: mUsuarios.get(e.idempresa)?.ultimo ?? null,
      legajosActivos,
      periodoAbierto: per ? { anio: per.anio, mes: per.mes } : null,
      etapa,
      atrasada: e.modalidad === "TERCERIZADA" && verLiq && (legajosActivos ?? 0) > 0 && (!u || ord(u.anio, u.mes) < mesAnterior),
      ultimoPeriodoLiquidado: verLiq && u ? { anio: u.anio, mes: u.mes } : null,
      liquidacionesAbiertas: abiertasN,
      liquidacionesConError: errorN,
      novedadesSinAprobar: novN,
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
    atrasadas: filas.filter((f) => f.atrasada).length,
    sinLegajos: filas.filter((f) => f.etapa === "SIN_LEGAJOS").length,
  };
}
