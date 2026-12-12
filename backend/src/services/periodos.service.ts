import type { TipoPeriodo, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { noEncontrado, ServiceError } from "../utils/errores";

const etiqueta = (p: { anio: number; mes: number; tipo: TipoPeriodo }) =>
  `Período ${String(p.mes).padStart(2, "0")}/${p.anio}${p.tipo === "MENSUAL" ? "" : ` (${p.tipo === "PRIMERA_QUINCENA" ? "1ª" : "2ª"} quincena)`}`;

// Fechas del período (DATE, UTC). La quincenal está prevista en el modelo pero no
// se desarrolla: se rechaza para no crear períodos que nada sabe liquidar.
function rango(anio: number, mes: number) {
  return {
    fechaDesde: new Date(Date.UTC(anio, mes - 1, 1)),
    fechaHasta: new Date(Date.UTC(anio, mes, 0)),
  };
}

export async function listarPeriodos(idempresa: number) {
  const [periodos, conteos] = await Promise.all([
    prisma.periodo.findMany({ where: { idempresa }, orderBy: [{ anio: "desc" }, { mes: "desc" }] }),
    prisma.novedad.groupBy({ by: ["idperiodo", "estado"], where: { idempresa, deletedAt: null }, _count: true }),
  ]);
  return periodos.map((p) => ({
    ...p,
    novedades: Object.fromEntries(conteos.filter((c) => c.idperiodo === p.idperiodo).map((c) => [c.estado, c._count])),
  }));
}

// 404 (no 403) si el período es de otra empresa.
export async function periodoDeEmpresa(idempresa: number, idperiodo: bigint) {
  const p = await prisma.periodo.findFirst({ where: { idperiodo, idempresa } });
  if (!p) throw noEncontrado("Período");
  return p;
}

export async function abrirPeriodo(actor: Usuario, idempresa: number, input: { anio: number; mes: number; tipo?: TipoPeriodo }) {
  const tipo = input.tipo ?? "MENSUAL";
  if (tipo !== "MENSUAL") throw new ServiceError("Por ahora solo se liquida por período mensual", 400);
  const dup = await prisma.periodo.findFirst({ where: { idempresa, anio: input.anio, mes: input.mes, tipo } });
  if (dup) throw new ServiceError(`${etiqueta(dup)} ya existe`, 409);
  return prisma.$transaction(async (tx) => {
    const p = await tx.periodo.create({ data: { idempresa, anio: input.anio, mes: input.mes, tipo, ...rango(input.anio, input.mes) } });
    await registrarActividad(tx, actor, "ALTA", "Periodos", p.idperiodo, { idempresa, entidadNombre: etiqueta(p) });
    return p;
  });
}

export async function resumenPeriodo(idempresa: number, idperiodo: bigint) {
  const p = await periodoDeEmpresa(idempresa, idperiodo);
  const [porEstado, legajosConNovedades, liquidaciones] = await Promise.all([
    prisma.novedad.groupBy({ by: ["estado"], where: { idempresa, idperiodo, deletedAt: null }, _count: true }),
    prisma.novedad.findMany({ where: { idempresa, idperiodo, deletedAt: null }, distinct: ["idlegajo"], select: { idlegajo: true } }),
    prisma.liquidacion.groupBy({ by: ["estado"], where: { idempresa, idperiodo }, _count: true }),
  ]);
  return {
    periodo: p,
    novedades: Object.fromEntries(porEstado.map((c) => [c.estado, c._count])),
    legajosConNovedades: legajosConNovedades.length,
    liquidaciones: Object.fromEntries(liquidaciones.map((c) => [c.estado, c._count])),
  };
}

// Cerrar congela las novedades (lo refuerza un trigger en la base). Para cerrar no
// puede quedar nada sin aprobar: lo pendiente, cargado u observado se resuelve antes.
export async function cerrarPeriodo(actor: Usuario, idempresa: number, idperiodo: bigint) {
  const p = await periodoDeEmpresa(idempresa, idperiodo);
  if (p.estado === "CERRADO") throw new ServiceError(`${etiqueta(p)} ya está cerrado`, 409);
  const sinAprobar = await prisma.novedad.groupBy({ by: ["estado"], where: { idempresa, idperiodo, deletedAt: null, estado: { not: "APROBADA" } }, _count: true });
  if (sinAprobar.length > 0) {
    const detalle = sinAprobar.map((c) => `${c._count} ${c.estado.toLowerCase()}(s)`).join(", ");
    throw new ServiceError(`No se puede cerrar: hay novedades sin aprobar (${detalle})`, 409);
  }
  await prisma.$transaction(async (tx) => {
    await tx.periodo.update({ where: { idperiodo }, data: { estado: "CERRADO", cerradoAt: new Date(), idusuarioCierra: actor.idusuario } });
    await registrarActividad(tx, actor, "CIERRE", "Periodos", idperiodo, { idempresa, entidadNombre: etiqueta(p) });
  });
}

// Reapertura controlada: exige un motivo, queda en periodo_reaperturas Y en la
// auditoría, y un trigger de la base rechaza reabrir sin ese registro. No se
// reabre un período con una liquidación cerrada (primero hay que reabrir esa).
export async function reabrirPeriodo(actor: Usuario, idempresa: number, idperiodo: bigint, motivo: string) {
  const p = await periodoDeEmpresa(idempresa, idperiodo);
  if (p.estado !== "CERRADO") throw new ServiceError(`${etiqueta(p)} no está cerrado`, 409);
  const cerradas = await prisma.liquidacion.count({ where: { idempresa, idperiodo, estado: "CERRADA" } });
  if (cerradas > 0) throw new ServiceError(`El período tiene ${cerradas} liquidación(es) cerrada(s): reabrilas antes`, 409);
  await prisma.$transaction(async (tx) => {
    await tx.periodoReapertura.create({ data: { idperiodo, idusuario: actor.idusuario, motivo } });
    await tx.periodo.update({ where: { idperiodo }, data: { estado: "ABIERTO", cerradoAt: null, idusuarioCierra: null } });
    await registrarActividad(tx, actor, "REAPERTURA", "Periodos", idperiodo, {
      idempresa,
      entidadNombre: etiqueta(p),
      cambios: { motivo, estadoAnterior: "CERRADO" },
    });
  });
}
