import { Prisma, type EstadoNovedad, type Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { periodoDeEmpresa } from "./periodos.service";
import { noEncontrado, ServiceError } from "../utils/errores";

type Tx = Prisma.TransactionClient;

export interface NovedadInput {
  idperiodo: bigint;
  idlegajo: bigint;
  idtiponovedad: number;
  cantidad?: string | null;
  importe?: string | null;
  fechaDesde?: Date | null;
  fechaHasta?: Date | null;
  observacion?: string | null;
  // PENDIENTE: registrada pero incompleta. CARGADA (por defecto): lista para revisar.
  estado?: "PENDIENTE" | "CARGADA";
}

const dia = (f: Date) => f.toISOString().slice(0, 10);

type TipoNov = { nmtiponovedad: string; unidad: "DIAS" | "HORAS" | "CANTIDAD" | "IMPORTE"; requiereRango: boolean };
type LegajoNov = { fechaIngreso: Date; fechaEgreso: Date | null };
type PeriodoNov = { fechaDesde: Date; fechaHasta: Date };

// Reglas de una novedad contra su tipo, su período y su legajo. PURA (sin base): la
// usan la carga manual y la importación, que valida miles de filas en memoria.
export function validarValores(
  tipo: TipoNov,
  legajo: LegajoNov,
  input: Pick<NovedadInput, "cantidad" | "importe" | "fechaDesde" | "fechaHasta" | "estado">,
  periodo: PeriodoNov
): { cantidad: string | null; importe: string | null } {
  const falla = (m: string) => new ServiceError(m, 400);
  // El legajo tiene que haber estado vigente en algún momento del período.
  if (legajo.fechaIngreso > periodo.fechaHasta) throw falla("El legajo ingresó después de este período");
  if (legajo.fechaEgreso && legajo.fechaEgreso < periodo.fechaDesde) throw falla("El legajo ya había egresado antes de este período");

  const monto = (v: string | null | undefined) => (v === undefined || v === null || v === "" ? null : v);
  const cantidad = monto(input.cantidad);
  const importe = monto(input.importe);
  const completa = (input.estado ?? "CARGADA") === "CARGADA";
  if (cantidad !== null && !/^[0-9]+(\.[0-9]{1,4})?$/.test(cantidad)) throw falla("Cantidad inválida (hasta 4 decimales, sin signo)");
  if (importe !== null && !/^[0-9]+(\.[0-9]{1,2})?$/.test(importe)) throw falla("Importe inválido (hasta 2 decimales, sin signo)");
  if (completa) {
    if (tipo.unidad === "IMPORTE") {
      if (importe === null) throw falla(`"${tipo.nmtiponovedad}" se carga por importe`);
      if (cantidad !== null) throw falla(`"${tipo.nmtiponovedad}" no lleva cantidad`);
    } else {
      if (cantidad === null) throw falla(`"${tipo.nmtiponovedad}" se carga por cantidad (${tipo.unidad.toLowerCase()})`);
      if (importe !== null) throw falla(`"${tipo.nmtiponovedad}" no lleva importe`);
    }
    if ((cantidad !== null && Number(cantidad) <= 0) || (importe !== null && Number(importe) <= 0)) throw falla("El valor tiene que ser mayor que cero");
    // Una cantidad de días no puede exceder el período; las horas, 24 por día.
    const diasPeriodo = Math.round((periodo.fechaHasta.getTime() - periodo.fechaDesde.getTime()) / 86400000) + 1;
    if (cantidad !== null && tipo.unidad === "DIAS" && Number(cantidad) > diasPeriodo) throw falla(`No puede haber más de ${diasPeriodo} días en el período`);
    if (cantidad !== null && tipo.unidad === "HORAS" && Number(cantidad) > diasPeriodo * 24) throw falla("Las horas exceden las del período");
  }
  if (tipo.requiereRango && completa && (!input.fechaDesde || !input.fechaHasta)) throw falla(`"${tipo.nmtiponovedad}" requiere fecha desde y hasta`);
  if (input.fechaDesde && input.fechaHasta && input.fechaHasta < input.fechaDesde) throw falla("'hasta' no puede ser anterior a 'desde'");
  for (const f of [input.fechaDesde, input.fechaHasta]) {
    if (f && (f < periodo.fechaDesde || f > periodo.fechaHasta)) throw falla(`La fecha ${dia(f)} está fuera del período`);
  }
  return { cantidad, importe };
}

// Misma validación para UNA novedad cargada a mano: busca el tipo y el legajo en la base.
export async function validarNovedad(tx: Tx | typeof prisma, idempresa: number, input: NovedadInput, periodo: PeriodoNov & { idperiodo: bigint }) {
  const tipo = await tx.tipoNovedad.findFirst({
    where: { idtiponovedad: input.idtiponovedad, deletedAt: null, activo: true, OR: [{ idempresa: null }, { idempresa }] },
  });
  if (!tipo) throw new ServiceError("El tipo de novedad no existe", 400);
  const legajo = await tx.legajo.findFirst({ where: { idlegajo: input.idlegajo, idempresa, deletedAt: null } });
  if (!legajo) throw noEncontrado("Legajo");
  const { cantidad, importe } = validarValores(tipo, legajo, input, periodo);
  return { tipo, legajo, cantidad, importe };
}

export interface FiltroNovedades {
  idperiodo?: bigint;
  idlegajo?: bigint;
  estado?: EstadoNovedad;
  idtiponovedad?: number;
  pagina?: number;
  limite?: number;
}

export async function listarNovedades(idempresa: number, f: FiltroNovedades) {
  const limite = Math.min(f.limite ?? 100, 500);
  const pagina = Math.max(f.pagina ?? 1, 1);
  const where: Prisma.NovedadWhereInput = {
    idempresa,
    deletedAt: null,
    ...(f.idperiodo ? { idperiodo: f.idperiodo } : {}),
    ...(f.idlegajo ? { idlegajo: f.idlegajo } : {}),
    ...(f.estado ? { estado: f.estado } : {}),
    ...(f.idtiponovedad ? { idtiponovedad: f.idtiponovedad } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.novedad.count({ where }),
    prisma.novedad.findMany({
      where,
      orderBy: [{ idlegajo: "asc" }, { idnovedad: "asc" }],
      skip: (pagina - 1) * limite,
      take: limite,
      include: {
        tipoNovedad: { select: { codigo: true, nmtiponovedad: true, unidad: true } },
        legajo: { select: { nrolegajo: true, persona: { select: { apellido: true, nombre: true } } } },
      },
    }),
  ]);
  return { total, pagina, limite, items };
}

async function novedadDeEmpresa(idempresa: number, idnovedad: bigint) {
  const n = await prisma.novedad.findFirst({ where: { idnovedad, idempresa, deletedAt: null }, include: { legajo: { select: { nrolegajo: true } } } });
  if (!n) throw noEncontrado("Novedad");
  return n;
}

function exigirAbierto(p: { estado: string; mes: number; anio: number }) {
  if (p.estado === "CERRADO") throw new ServiceError(`El período ${String(p.mes).padStart(2, "0")}/${p.anio} está cerrado: las novedades no se pueden modificar`, 409);
}

export async function crearNovedad(actor: Usuario, idempresa: number, input: NovedadInput) {
  const periodo = await periodoDeEmpresa(idempresa, input.idperiodo);
  exigirAbierto(periodo);
  const { tipo, legajo, cantidad, importe } = await validarNovedad(prisma, idempresa, input, periodo);
  return prisma.$transaction(async (tx) => {
    const n = await tx.novedad.create({
      data: {
        idempresa,
        idperiodo: input.idperiodo,
        idlegajo: input.idlegajo,
        idtiponovedad: input.idtiponovedad,
        cantidad,
        importe,
        fechaDesde: input.fechaDesde ?? null,
        fechaHasta: input.fechaHasta ?? null,
        observacion: input.observacion?.trim() || null,
        estado: input.estado ?? "CARGADA",
        idusuarioCarga: actor.idusuario,
      },
    });
    await registrarActividad(tx, actor, "ALTA", "Novedades", n.idnovedad, {
      idempresa,
      entidadNombre: `Legajo ${legajo.nrolegajo}: ${tipo.nmtiponovedad}`,
      cambios: [{ campo: "valor", anterior: null, nuevo: cantidad ?? importe }],
    });
    return { idnovedad: n.idnovedad };
  });
}

// Editar una novedad aprobada la devuelve a CARGADA: lo aprobado es lo que se revisó.
export async function editarNovedad(actor: Usuario, idempresa: number, idnovedad: bigint, input: Omit<NovedadInput, "idperiodo" | "idlegajo" | "idtiponovedad"> & { idtiponovedad?: number }) {
  const actual = await novedadDeEmpresa(idempresa, idnovedad);
  const periodo = await periodoDeEmpresa(idempresa, actual.idperiodo);
  exigirAbierto(periodo);
  const completo: NovedadInput = { ...input, idperiodo: actual.idperiodo, idlegajo: actual.idlegajo, idtiponovedad: input.idtiponovedad ?? actual.idtiponovedad };
  const { tipo, cantidad, importe } = await validarNovedad(prisma, idempresa, completo, periodo);
  const nuevoEstado: EstadoNovedad = input.estado ?? (actual.estado === "PENDIENTE" ? "CARGADA" : actual.estado === "APROBADA" ? "CARGADA" : actual.estado);
  return prisma.$transaction(async (tx) => {
    await tx.novedad.update({
      where: { idnovedad },
      data: {
        idtiponovedad: completo.idtiponovedad,
        cantidad,
        importe,
        fechaDesde: input.fechaDesde ?? null,
        fechaHasta: input.fechaHasta ?? null,
        observacion: input.observacion?.trim() || null,
        estado: nuevoEstado,
        idusuarioAprueba: null,
        aprobadaAt: null,
      },
    });
    await registrarActividad(tx, actor, "MODIFICACION", "Novedades", idnovedad, {
      idempresa,
      entidadNombre: `Legajo ${actual.legajo.nrolegajo}: ${tipo.nmtiponovedad}`,
      cambios: [
        { campo: "valor", anterior: actual.cantidad?.toString() ?? actual.importe?.toString() ?? null, nuevo: cantidad ?? importe },
        ...(actual.estado !== nuevoEstado ? [{ campo: "estado", anterior: actual.estado, nuevo: nuevoEstado }] : []),
      ],
    });
    return { idnovedad };
  });
}

export async function eliminarNovedad(actor: Usuario, idempresa: number, idnovedad: bigint) {
  const n = await novedadDeEmpresa(idempresa, idnovedad);
  exigirAbierto(await periodoDeEmpresa(idempresa, n.idperiodo));
  await prisma.$transaction(async (tx) => {
    await tx.novedad.update({ where: { idnovedad }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Novedades", idnovedad, { idempresa, entidadNombre: `Legajo ${n.legajo.nrolegajo}: novedad ${idnovedad}` });
  });
}

// Cambio de estado en bloque (revisar, observar, aprobar) atómico: o se cambian
// todas o ninguna. Todas tienen que ser de la empresa y de un período abierto.
export async function cambiarEstado(actor: Usuario, idempresa: number, ids: bigint[], estado: "CARGADA" | "OBSERVADA" | "APROBADA", observacion?: string | null) {
  const unicos = [...new Set(ids)];
  const novedades = await prisma.novedad.findMany({ where: { idnovedad: { in: unicos }, idempresa, deletedAt: null }, include: { periodo: true } });
  if (novedades.length !== unicos.length) throw noEncontrado("Novedad");
  const cerrado = novedades.find((n) => n.periodo.estado === "CERRADO");
  if (cerrado) exigirAbierto(cerrado.periodo);
  if (estado === "OBSERVADA" && !observacion?.trim()) throw new ServiceError("Para observar una novedad hay que indicar el motivo", 400);
  // Una novedad sin valor (borrador PENDIENTE) no puede pasar a cargada, observada ni aprobada:
  // primero se completa. Lo exige también un CHECK en la base.
  const incompletas = novedades.filter((n) => n.cantidad === null && n.importe === null);
  if (incompletas.length > 0) throw new ServiceError(`${incompletas.length} novedad(es) están incompletas (sin cantidad ni importe): completalas antes de cambiarles el estado`, 409);
  const ahora = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.novedad.updateMany({
      where: { idnovedad: { in: unicos } },
      data: {
        estado,
        ...(observacion?.trim() ? { observacion: observacion.trim() } : {}),
        ...(estado === "APROBADA" ? { idusuarioAprueba: actor.idusuario, aprobadaAt: ahora } : { idusuarioAprueba: null, aprobadaAt: null }),
      },
    });
    const periodos = [...new Set(novedades.map((n) => n.idperiodo))];
    await registrarActividad(tx, actor, "MODIFICACION", "Novedades", periodos[0], {
      idempresa,
      entidadNombre: `${unicos.length} novedad(es) → ${estado}`,
      cambios: { estado, cantidad: unicos.length, ids: unicos.slice(0, 200).map(String), ...(observacion?.trim() ? { observacion: observacion.trim() } : {}) },
    });
  });
  return { actualizadas: unicos.length };
}
