import { Prisma, type TipoLiquidacion, type Usuario } from "@prisma/client";
import ExcelJS from "exceljs";
import { prisma } from "./prisma";
import { registrarActividad, registrarConsultaSensible } from "./auditoria.service";
import { periodoDeEmpresa } from "./periodos.service";
import { calcularLiquidacion, type FilaCalculada } from "../liquidacion/calculo";
import { compararNetos } from "../liquidacion/comparacion";
import { generarPdf, type ReciboDatos } from "../liquidacion/reciboPdf";
import { Decimal, aTexto } from "../motor";
import { noEncontrado, ServiceError } from "../utils/errores";

const dia = (d: Date) => d.toISOString().slice(0, 10);
const txt = (d: { toFixed(): string } | null | undefined) => (d ? d.toFixed() : "0");
const etiquetaPeriodo = (p: { anio: number; mes: number }) => `${String(p.mes).padStart(2, "0")}/${p.anio}`;
const TRANSACCION = { timeout: 120_000, maxWait: 15_000 };

// ---------------------------------------------------------------------------
// Lectura
// ---------------------------------------------------------------------------

// 404 (no 403) si la liquidación es de otra empresa.
async function liquidacionDeEmpresa(idempresa: number, id: bigint) {
  const l = await prisma.liquidacion.findFirst({ where: { idliquidacion: id, idempresa }, include: { periodo: true } });
  if (!l) throw noEncontrado("Liquidación");
  return l;
}

// Novedades del período que todavía no están aprobadas (pendientes, cargadas u observadas): la liquidación
// solo toma las aprobadas, y calcular se rechaza mientras haya alguna. Por período, en una sola consulta.
async function novedadesPendientesPorPeriodo(idempresa: number, idperiodos: bigint[]): Promise<Map<string, number>> {
  if (idperiodos.length === 0) return new Map();
  const filas = await prisma.novedad.groupBy({ by: ["idperiodo"], where: { idempresa, idperiodo: { in: idperiodos }, deletedAt: null, estado: { not: "APROBADA" } }, _count: true });
  return new Map(filas.map((f) => [String(f.idperiodo), f._count]));
}

export async function listarLiquidaciones(idempresa: number, idperiodo?: bigint) {
  const filas = await listarLiquidacionesSinPendientes(idempresa, idperiodo);
  const pendientes = await novedadesPendientesPorPeriodo(idempresa, [...new Set(filas.map((f) => f.idperiodo))]);
  return filas.map((f) => ({ ...f, novedadesPendientes: pendientes.get(String(f.idperiodo)) ?? 0 }));
}

function listarLiquidacionesSinPendientes(idempresa: number, idperiodo?: bigint) {
  return prisma.liquidacion.findMany({
    where: { idempresa, ...(idperiodo ? { idperiodo } : {}) },
    orderBy: [{ idperiodo: "desc" }, { tipo: "asc" }, { nro: "desc" }],
    take: 200,
    select: {
      idliquidacion: true, idperiodo: true, tipo: true, nro: true, descripcion: true, estado: true, fechaPago: true, fechaReglas: true,
      calculadaAt: true, cerradaAt: true, versionMotor: true, hashReglas: true, periodo: { select: { anio: true, mes: true } },
    },
  });
}

export async function obtenerLiquidacion(idempresa: number, id: bigint) {
  const l = await liquidacionDeEmpresa(idempresa, id);
  const filas = await prisma.liquidacionLegajo.findMany({
    where: { idliquidacion: id },
    select: { estado: true, totalRemunerativo: true, totalNoRemunerativo: true, totalDescuentos: true, neto: true, totalContribuciones: true },
  });
  let tot = { remunerativo: new Decimal(0), noRemunerativo: new Decimal(0), descuentos: new Decimal(0), neto: new Decimal(0), contribuciones: new Decimal(0) };
  const porEstado: Record<string, number> = {};
  for (const f of filas) {
    porEstado[f.estado] = (porEstado[f.estado] ?? 0) + 1;
    if (f.estado !== "CALCULADO") continue;
    tot = {
      remunerativo: tot.remunerativo.plus(txt(f.totalRemunerativo)),
      noRemunerativo: tot.noRemunerativo.plus(txt(f.totalNoRemunerativo)),
      descuentos: tot.descuentos.plus(txt(f.totalDescuentos)),
      neto: tot.neto.plus(txt(f.neto)),
      contribuciones: tot.contribuciones.plus(txt(f.totalContribuciones)),
    };
  }
  const { reglasSnapshot, periodo, ...cabecera } = l;
  const novedadesPendientes = (await novedadesPendientesPorPeriodo(idempresa, [l.idperiodo])).get(String(l.idperiodo)) ?? 0;
  return {
    ...cabecera,
    novedadesPendientes,
    periodo: { idperiodo: periodo.idperiodo, anio: periodo.anio, mes: periodo.mes, estado: periodo.estado, fechaDesde: periodo.fechaDesde, fechaHasta: periodo.fechaHasta },
    // El snapshot de reglas es grande: se pide aparte. Acá solo si existe y su hash.
    tieneSnapshot: reglasSnapshot !== null,
    legajos: porEstado,
    totales: Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, aTexto(v)])),
    costoLaboral: aTexto(tot.remunerativo.plus(tot.noRemunerativo).plus(tot.contribuciones)),
  };
}

export async function obtenerSnapshot(idempresa: number, id: bigint) {
  const l = await liquidacionDeEmpresa(idempresa, id);
  return { hashReglas: l.hashReglas, versionMotor: l.versionMotor, fechaReglas: l.fechaReglas, reglasSnapshot: l.reglasSnapshot };
}

export async function listarLegajosLiquidados(idempresa: number, id: bigint, f: { q?: string; estado?: "CALCULADO" | "CON_ERROR" | "EXCLUIDO"; pagina?: number; limite?: number }) {
  await liquidacionDeEmpresa(idempresa, id);
  const limite = Math.min(f.limite ?? 100, 500);
  const pagina = Math.max(f.pagina ?? 1, 1);
  const q = f.q?.trim();
  const where: Prisma.LiquidacionLegajoWhereInput = {
    idliquidacion: id,
    ...(f.estado ? { estado: f.estado } : {}),
    ...(q ? { OR: [{ apellidoNombre: { contains: q, mode: "insensitive" } }, { cuil: { startsWith: q } }, ...(/^\d{1,9}$/.test(q) ? [{ nrolegajo: Number(q) }] : [])] } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.liquidacionLegajo.count({ where }),
    prisma.liquidacionLegajo.findMany({
      where,
      orderBy: { nrolegajo: "asc" },
      skip: (pagina - 1) * limite,
      take: limite,
      select: {
        idliquidacionlegajo: true, idlegajo: true, nrolegajo: true, apellidoNombre: true, cuil: true, estado: true, errores: true,
        totalRemunerativo: true, totalNoRemunerativo: true, totalDescuentos: true, neto: true, totalContribuciones: true, recibo: { select: { numero: true, estado: true } },
      },
    }),
  ]);
  return { total, pagina, limite, items };
}

// Detalle con la trazabilidad completa de cada importe: fórmula, valores de entrada y bases.
export async function detalleLegajoLiquidado(idempresa: number, id: bigint, idll: bigint) {
  await liquidacionDeEmpresa(idempresa, id);
  const ll = await prisma.liquidacionLegajo.findFirst({
    where: { idliquidacionlegajo: idll, idliquidacion: id },
    include: { items: { orderBy: { orden: "asc" } }, bases: { orderBy: { codigoBase: "asc" } }, recibo: true },
  });
  if (!ll) throw noEncontrado("Legajo liquidado");
  return ll;
}

// ---------------------------------------------------------------------------
// Alta
// ---------------------------------------------------------------------------

export async function crearLiquidacion(
  actor: Usuario,
  idempresa: number,
  input: { idperiodo: bigint; tipo: TipoLiquidacion; fechaPago?: Date | null; fechaReglas?: Date | null; descripcion?: string | null }
) {
  // Un solo tipo está implementado: la complementaria, el SAC, la final y el retroactivo
  // necesitan decidir qué novedades y qué conceptos entran, y las novedades no
  // registran en qué liquidación se usaron (pregunta abierta, docs/liquidacion.md).
  if (input.tipo !== "ORDINARIA") throw new ServiceError(`El tipo ${input.tipo} todavía no está implementado: por ahora solo se liquida la ordinaria mensual`, 400);
  const periodo = await periodoDeEmpresa(idempresa, input.idperiodo);
  const fechaReglas = input.fechaReglas ?? periodo.fechaHasta;
  if (fechaReglas < periodo.fechaDesde || fechaReglas > periodo.fechaHasta) throw new ServiceError("La fecha de reglas tiene que estar dentro del período", 400);

  const previas = await prisma.liquidacion.findMany({ where: { idperiodo: input.idperiodo, tipo: input.tipo } });
  const vigente = previas.find((p) => p.estado !== "ANULADA");
  if (vigente) throw new ServiceError(`Ya hay una liquidación ${input.tipo.toLowerCase()} de ${etiquetaPeriodo(periodo)} (nº ${vigente.nro}, ${vigente.estado}). Anulala para hacer otra`, 409);
  const nro = Math.max(0, ...previas.map((p) => p.nro)) + 1;

  return prisma.$transaction(async (tx) => {
    const l = await tx.liquidacion.create({
      data: {
        idempresa,
        idperiodo: input.idperiodo,
        tipo: input.tipo,
        nro,
        descripcion: input.descripcion?.trim() || null,
        fechaPago: input.fechaPago ?? null,
        fechaReglas,
        idusuarioCrea: actor.idusuario,
      },
    });
    await registrarActividad(tx, actor, "ALTA", "Liquidaciones", l.idliquidacion, { idempresa, entidadNombre: `Liquidación ${input.tipo.toLowerCase()} ${etiquetaPeriodo(periodo)} nº ${nro}` });
    return l;
  });
}

// ---------------------------------------------------------------------------
// Cálculo (preliquidación)
// ---------------------------------------------------------------------------

function filaALegajo(f: FilaCalculada, idliquidacion: bigint, idempresa: number, estado: "CALCULADO" | "CON_ERROR" | "EXCLUIDO" = f.estado) {
  const t = f.resultado?.totales;
  return {
    idliquidacion,
    idempresa,
    idlegajo: f.idlegajo,
    estado,
    nrolegajo: f.nrolegajo,
    apellidoNombre: f.apellidoNombre,
    cuil: f.cuil,
    idlegajocondicion: f.idlegajocondicion,
    condicionesSnapshot: f.condicionesSnapshot,
    datosReciboSnapshot: f.datosReciboSnapshot,
    entradas: f.entradas,
    totalRemunerativo: t ? aTexto(t.remunerativo) : "0",
    totalNoRemunerativo: t ? aTexto(t.noRemunerativo) : "0",
    totalDescuentos: t ? aTexto(t.descuentos) : "0",
    neto: t ? aTexto(t.neto) : "0",
    totalContribuciones: t ? aTexto(t.contribuciones) : "0",
    errores: f.errores.length ? (f.errores as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
  };
}

function itemsYBases(f: FilaCalculada, idll: bigint) {
  const r = f.resultado;
  if (!r) return { items: [], bases: [] };
  return {
    items: r.items.map((it) => ({
      idliquidacionlegajo: idll,
      idconcepto: it.idconcepto ? BigInt(it.idconcepto) : null,
      idconceptoversion: it.idconceptoversion ? BigInt(it.idconceptoversion) : null,
      codigo: it.codigo,
      descripcion: it.descripcion,
      tipo: it.tipo,
      imprimeRecibo: it.imprimeRecibo,
      orden: it.orden,
      cantidad: it.cantidad ? aTexto(it.cantidad) : null,
      base: it.base ? aTexto(it.base) : null,
      importe: aTexto(it.importe),
      importeSinRedondeo: aTexto(it.importeSinRedondeo.toDecimalPlaces(6)),
      formula: it.formula,
      entradas: it.entradas as Prisma.InputJsonValue,
      bases: it.bases as unknown as Prisma.InputJsonValue,
    })),
    bases: r.bases.map((b) => ({ idliquidacionlegajo: idll, codigoBase: b.codigo, importe: aTexto(b.importe) })),
  };
}

export async function calcular(actor: Usuario, idempresa: number, id: bigint) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  if (liq.estado !== "PRELIQUIDADA" && liq.estado !== "REABIERTA") throw new ServiceError(`La liquidación está ${liq.estado}: solo se calcula una preliquidación o una reabierta`, 409);

  // Solo se liquida lo que alguien revisó y aprobó.
  const sinAprobar = await prisma.novedad.groupBy({ by: ["estado"], where: { idempresa, idperiodo: liq.idperiodo, deletedAt: null, estado: { not: "APROBADA" } }, _count: true });
  if (sinAprobar.length) {
    throw new ServiceError(`Hay novedades sin aprobar (${sinAprobar.map((c) => `${c._count} ${c.estado.toLowerCase()}(s)`).join(", ")}): aprobalas antes de calcular`, 409);
  }

  const calc = await calcularLiquidacion({ idempresa, periodo: liq.periodo, fechaReglas: liq.fechaReglas, fechaPago: liq.fechaPago });
  if (calc.filas.length === 0) throw new ServiceError("No hay legajos vigentes en este período", 409);

  await prisma.$transaction(async (tx) => {
    const conRecibos = await tx.recibo.count({ where: { liquidacionLegajo: { idliquidacion: id } } });
    if (conRecibos === 0) {
      // Camino normal: se reemplaza todo en bloque (items y bases se borran en cascada).
      await tx.liquidacionLegajo.deleteMany({ where: { idliquidacion: id } });
      const creados = await tx.liquidacionLegajo.createManyAndReturn({ data: calc.filas.map((f) => filaALegajo(f, id, idempresa)), select: { idliquidacionlegajo: true, idlegajo: true } });
      const idll = new Map(creados.map((c) => [String(c.idlegajo), c.idliquidacionlegajo]));
      const todos = calc.filas.map((f) => itemsYBases(f, idll.get(String(f.idlegajo))!));
      const items = todos.flatMap((t) => t.items);
      const bases = todos.flatMap((t) => t.bases);
      for (let i = 0; i < items.length; i += 2000) await tx.liquidacionItem.createMany({ data: items.slice(i, i + 2000) });
      for (let i = 0; i < bases.length; i += 2000) await tx.liquidacionBase.createMany({ data: await conIdBase(tx, bases.slice(i, i + 2000)) });
    } else {
      // Reabierta con recibos ya emitidos: se actualiza en el lugar para conservar los
      // números de recibo (la fila de cada legajo no se borra).
      const existentes = new Map((await tx.liquidacionLegajo.findMany({ where: { idliquidacion: id }, select: { idliquidacionlegajo: true, idlegajo: true } })).map((e) => [String(e.idlegajo), e.idliquidacionlegajo]));
      const nuevos = new Set(calc.filas.map((f) => String(f.idlegajo)));
      for (const f of calc.filas) {
        const datos = filaALegajo(f, id, idempresa);
        let idll = existentes.get(String(f.idlegajo));
        if (idll) {
          await tx.liquidacionLegajo.update({ where: { idliquidacionlegajo: idll }, data: datos });
          await tx.liquidacionItem.deleteMany({ where: { idliquidacionlegajo: idll } });
          await tx.liquidacionBase.deleteMany({ where: { idliquidacionlegajo: idll } });
        } else {
          idll = (await tx.liquidacionLegajo.create({ data: datos })).idliquidacionlegajo;
        }
        const { items, bases } = itemsYBases(f, idll);
        if (items.length) await tx.liquidacionItem.createMany({ data: items });
        if (bases.length) await tx.liquidacionBase.createMany({ data: await conIdBase(tx, bases) });
      }
      for (const [idlegajo, idll] of existentes) {
        if (nuevos.has(idlegajo)) continue;
        await tx.liquidacionItem.deleteMany({ where: { idliquidacionlegajo: idll } });
        await tx.liquidacionBase.deleteMany({ where: { idliquidacionlegajo: idll } });
        await tx.liquidacionLegajo.update({ where: { idliquidacionlegajo: idll }, data: { estado: "EXCLUIDO", totalRemunerativo: "0", totalNoRemunerativo: "0", totalDescuentos: "0", neto: "0", totalContribuciones: "0" } });
      }
    }
    await tx.liquidacion.update({
      where: { idliquidacion: id },
      data: { calculadaAt: new Date(), hashReglas: calc.hashReglas, versionMotor: calc.versionMotor, reglasSnapshot: calc.snapshot ? (calc.snapshot as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
    });
    await registrarActividad(tx, actor, "MODIFICACION", "Liquidaciones", id, {
      idempresa,
      entidadNombre: `Liquidación ${liq.tipo.toLowerCase()} ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`,
      cambios: { accion: "calcular", legajos: calc.filas.length, conError: calc.filas.filter((f) => f.estado === "CON_ERROR").length, hashReglas: calc.hashReglas?.slice(0, 12) ?? null },
    });
  }, TRANSACCION);

  return resumenCalculo(id);
}

// liquidacion_bases tiene PK (idliquidacionlegajo, idbase): hay que resolver el id de cada código.
let cacheBases: Map<string, number> | null = null;
async function conIdBase(tx: Prisma.TransactionClient, filas: Array<{ idliquidacionlegajo: bigint; codigoBase: string; importe: string }>) {
  if (!cacheBases) cacheBases = new Map((await tx.baseImponible.findMany()).map((b) => [b.codigo, b.idbase]));
  return filas.map((f) => {
    const idbase = cacheBases!.get(f.codigoBase);
    if (!idbase) throw new ServiceError(`Base imponible desconocida: ${f.codigoBase}`, 500);
    return { ...f, idbase };
  });
}

async function resumenCalculo(id: bigint) {
  const filas = await prisma.liquidacionLegajo.groupBy({ by: ["estado"], where: { idliquidacion: id }, _count: true, _sum: { neto: true } });
  return {
    idliquidacion: id,
    legajos: Object.fromEntries(filas.map((f) => [f.estado, f._count])),
    netoTotal: txt(filas.find((f) => f.estado === "CALCULADO")?._sum.neto ?? null),
  };
}

// ---------------------------------------------------------------------------
// Cierre y reapertura
// ---------------------------------------------------------------------------

export async function cerrar(actor: Usuario, idempresa: number, id: bigint, opciones: { omitirConError?: boolean } = {}) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  if (liq.estado !== "PRELIQUIDADA" && liq.estado !== "REABIERTA") throw new ServiceError(`La liquidación está ${liq.estado}: solo se cierra una preliquidación o una reabierta`, 409);
  if (liq.periodo.estado !== "CERRADO") throw new ServiceError(`Primero cerrá el período ${etiquetaPeriodo(liq.periodo)} (así las novedades quedan congeladas)`, 409);
  if (!liq.calculadaAt || !liq.hashReglas) throw new ServiceError("La liquidación todavía no se calculó", 409);

  // Recalcula en seco y compara con lo guardado: si cambió una regla, una escala, un
  // legajo o una novedad desde el cálculo, lo que se cerraría no es lo que se revisó.
  const guardados = await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: id } });
  const calc = await calcularLiquidacion({ idempresa, periodo: liq.periodo, fechaReglas: liq.fechaReglas, fechaPago: liq.fechaPago });
  const porLegajo = new Map(guardados.map((g) => [String(g.idlegajo), g]));
  const distintos: string[] = [];
  for (const f of calc.filas) {
    const g = porLegajo.get(String(f.idlegajo));
    const t = f.resultado?.totales;
    if (!g || g.estado === "EXCLUIDO" || g.estado !== f.estado || txt(g.neto) !== (t ? aTexto(t.neto) : "0") || txt(g.totalContribuciones) !== (t ? aTexto(t.contribuciones) : "0")) distintos.push(String(f.nrolegajo));
  }
  for (const g of guardados) if (g.estado !== "EXCLUIDO" && !calc.filas.some((f) => String(f.idlegajo) === String(g.idlegajo))) distintos.push(String(g.nrolegajo));
  if (distintos.length || calc.hashReglas !== liq.hashReglas) {
    throw new ServiceError(`Los datos cambiaron desde el cálculo${distintos.length ? ` (legajos ${[...new Set(distintos)].slice(0, 10).join(", ")}${distintos.length > 10 ? "…" : ""})` : " (cambiaron las reglas)"}: volvé a calcular antes de cerrar`, 409);
  }

  const conError = guardados.filter((g) => g.estado === "CON_ERROR");
  if (conError.length && !opciones.omitirConError) {
    throw new ServiceError(`${conError.length} legajo(s) con error (${conError.slice(0, 5).map((g) => g.nrolegajo).join(", ")}): corregilos y recalculá, o cerrá omitiéndolos`, 409);
  }
  const aLiquidar = guardados.filter((g) => g.estado === "CALCULADO");
  if (aLiquidar.length === 0) throw new ServiceError("No hay ningún legajo calculado para cerrar", 409);

  return prisma.$transaction(async (tx) => {
    // Los legajos con error se excluyen ANTES de cerrar: después un trigger impide tocarlos.
    if (conError.length) await tx.liquidacionLegajo.updateMany({ where: { idliquidacionlegajo: { in: conError.map((g) => g.idliquidacionlegajo) } }, data: { estado: "EXCLUIDO" } });
    await tx.liquidacion.update({ where: { idliquidacion: id }, data: { estado: "CERRADA", cerradaAt: new Date(), idusuarioCierra: actor.idusuario } });

    // Numeración correlativa por empresa. Se bloquea la fila de la empresa para que dos
    // cierres simultáneos no repitan números.
    await tx.$queryRaw`SELECT idempresa FROM empresas WHERE idempresa = ${idempresa} FOR UPDATE`;
    const ultimo = await tx.recibo.aggregate({ where: { idempresa }, _max: { numero: true } });
    let numero = (ultimo._max.numero ?? 0) + 1;
    const existentes = new Map((await tx.recibo.findMany({ where: { liquidacionLegajo: { idliquidacion: id } } })).map((r) => [String(r.idliquidacionlegajo), r]));
    const nuevos: Prisma.ReciboCreateManyInput[] = [];
    let reactivados = 0;
    for (const g of aLiquidar.sort((a, b) => a.nrolegajo - b.nrolegajo)) {
      const previo = existentes.get(String(g.idliquidacionlegajo));
      if (previo) {
        // Reapertura y nuevo cierre: el recibo conserva su número y se vuelve a emitir.
        await tx.recibo.update({ where: { idrecibo: previo.idrecibo }, data: { estado: "GENERADO", generadoAt: new Date() } });
        reactivados++;
      } else {
        nuevos.push({ idliquidacionlegajo: g.idliquidacionlegajo, idempresa, numero: numero++ });
      }
    }
    if (nuevos.length) await tx.recibo.createMany({ data: nuevos });
    await registrarActividad(tx, actor, "CIERRE", "Liquidaciones", id, {
      idempresa,
      entidadNombre: `Liquidación ${liq.tipo.toLowerCase()} ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`,
      cambios: { legajos: aLiquidar.length, omitidosConError: conError.length, recibosNuevos: nuevos.length, recibosReemitidos: reactivados, hashReglas: liq.hashReglas!.slice(0, 12) },
    });
    return { legajos: aLiquidar.length, omitidosConError: conError.length, recibosNuevos: nuevos.length, recibosReemitidos: reactivados };
  }, TRANSACCION);
}

// Reapertura controlada: exige motivo, guarda una copia de lo que estaba cerrado (para
// no perderlo cuando se recalcule) y deja registro en la auditoría. Un trigger de la
// base rechaza reabrir sin esa fila de reapertura. Los recibos quedan anulados hasta
// el nuevo cierre.
export async function reabrir(actor: Usuario, idempresa: number, id: bigint, motivo: string) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  if (liq.estado !== "CERRADA") throw new ServiceError("Solo se reabre una liquidación cerrada", 409);
  const filas = await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: id }, include: { recibo: { select: { numero: true } } } });
  const anterior = {
    hashReglas: liq.hashReglas,
    versionMotor: liq.versionMotor,
    fechaReglas: dia(liq.fechaReglas),
    calculadaAt: liq.calculadaAt,
    cerradaAt: liq.cerradaAt,
    legajos: filas.map((f) => ({ idlegajo: f.idlegajo, nrolegajo: f.nrolegajo, estado: f.estado, neto: txt(f.neto), remunerativo: txt(f.totalRemunerativo), noRemunerativo: txt(f.totalNoRemunerativo), descuentos: txt(f.totalDescuentos), contribuciones: txt(f.totalContribuciones), recibo: f.recibo?.numero ?? null })),
  };
  await prisma.$transaction(async (tx) => {
    await tx.liquidacionReapertura.create({ data: { idliquidacion: id, idusuario: actor.idusuario, motivo, snapshotAnterior: JSON.parse(JSON.stringify(anterior, (_k, v) => (typeof v === "bigint" ? v.toString() : v))) } });
    await tx.liquidacion.update({ where: { idliquidacion: id }, data: { estado: "REABIERTA" } });
    await tx.recibo.updateMany({ where: { liquidacionLegajo: { idliquidacion: id } }, data: { estado: "ANULADO" } });
    await registrarActividad(tx, actor, "REAPERTURA", "Liquidaciones", id, {
      idempresa,
      entidadNombre: `Liquidación ${liq.tipo.toLowerCase()} ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`,
      cambios: { motivo, estadoAnterior: "CERRADA", hashReglas: liq.hashReglas?.slice(0, 12) ?? null },
    });
  });
}

export async function anular(actor: Usuario, idempresa: number, id: bigint, motivo: string) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  if (liq.estado === "ANULADA") throw new ServiceError("La liquidación ya está anulada", 409);
  if (liq.estado === "CERRADA") throw new ServiceError("Una liquidación cerrada se reabre primero (con su motivo) y recién después se anula", 409);
  await prisma.$transaction(async (tx) => {
    await tx.recibo.updateMany({ where: { liquidacionLegajo: { idliquidacion: id } }, data: { estado: "ANULADO" } });
    await tx.liquidacion.update({ where: { idliquidacion: id }, data: { estado: "ANULADA" } });
    await registrarActividad(tx, actor, "MODIFICACION", "Liquidaciones", id, {
      idempresa,
      entidadNombre: `Liquidación ${liq.tipo.toLowerCase()} ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`,
      cambios: { accion: "anular", motivo, estadoAnterior: liq.estado },
    });
  });
}

// ---------------------------------------------------------------------------
// Comparación con el período anterior
// ---------------------------------------------------------------------------

export async function comparacion(idempresa: number, id: bigint, umbral = "20") {
  if (!/^\d+(\.\d+)?$/.test(umbral)) throw new ServiceError("Umbral inválido", 400);
  const liq = await liquidacionDeEmpresa(idempresa, id);
  const mesAnt = liq.periodo.mes === 1 ? { anio: liq.periodo.anio - 1, mes: 12 } : { anio: liq.periodo.anio, mes: liq.periodo.mes - 1 };
  const previa = await prisma.liquidacion.findFirst({
    where: { idempresa, tipo: liq.tipo, estado: "CERRADA", periodo: { ...mesAnt, tipo: "MENSUAL" } },
    orderBy: { nro: "desc" },
  });
  const leer = async (idl: bigint) =>
    (await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: idl, estado: "CALCULADO" }, select: { idlegajo: true, nrolegajo: true, apellidoNombre: true, neto: true } })).map((r) => ({
      idlegajo: String(r.idlegajo), nrolegajo: r.nrolegajo, apellidoNombre: r.apellidoNombre, neto: txt(r.neto),
    }));
  const actuales = await leer(id);
  const anteriores = previa ? await leer(previa.idliquidacion) : [];
  const filas = compararNetos(actuales, anteriores, umbral);
  return {
    umbral,
    anterior: previa ? { idliquidacion: previa.idliquidacion, anio: mesAnt.anio, mes: mesAnt.mes } : null,
    alertas: filas.filter((f) => f.alerta).length,
    filas: previa ? filas : filas.map((f) => ({ ...f, alerta: null })),
  };
}

// ---------------------------------------------------------------------------
// Recibos (PDF) y reportes
// ---------------------------------------------------------------------------

type FilaConItems = Prisma.LiquidacionLegajoGetPayload<{ include: { items: true; recibo: true; liquidacion: true } }>;

function datosDeRecibo(ll: FilaConItems): ReciboDatos {
  const s = ll.datosReciboSnapshot as any;
  return {
    numero: ll.recibo?.numero ?? null,
    estado: ll.recibo?.estado ?? "PRELIQUIDACION",
    tipoLiquidacion: ll.liquidacion.tipo,
    empresa: s.empresa,
    periodo: s.periodo,
    fechaPago: s.fechaPago,
    legajo: s.legajo,
    condicion: s.condicion,
    cuenta: s.cuenta,
    items: ll.items
      .filter((i) => i.imprimeRecibo && i.tipo !== "CONTRIBUCION" && i.tipo !== "INFORMATIVO")
      .sort((a, b) => a.orden - b.orden)
      .map((i) => ({ codigo: i.codigo, descripcion: i.descripcion, tipo: i.tipo, cantidad: i.cantidad ? txt(i.cantidad) : null, importe: txt(i.importe) })),
    totales: { remunerativo: txt(ll.totalRemunerativo), noRemunerativo: txt(ll.totalNoRemunerativo), descuentos: txt(ll.totalDescuentos), neto: txt(ll.neto) },
  };
}

// El recibo existe recién al cerrar (ahí se numera). Se arma desde los datos congelados y
// leerlo queda registrado como consulta sensible ANTES de entregarlo.
export async function reciboPdf(actor: Usuario, idempresa: number, id: bigint, idll: bigint, ip?: string | null) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  if (liq.estado !== "CERRADA") throw new ServiceError("Los recibos se emiten al cerrar la liquidación", 409);
  const ll = await prisma.liquidacionLegajo.findFirst({ where: { idliquidacionlegajo: idll, idliquidacion: id, estado: "CALCULADO" }, include: { items: true, recibo: true, liquidacion: true } });
  if (!ll || !ll.recibo) throw noEncontrado("Recibo");
  await registrarConsultaSensible(actor, "Recibos", idll, { idempresa, entidadNombre: `Recibo ${ll.recibo.numero} · legajo ${ll.nrolegajo}`, que: "ver_recibo", ip });
  return { pdf: await generarPdf([datosDeRecibo(ll)]), nombre: `recibo-${String(ll.recibo.numero).padStart(8, "0")}.pdf` };
}

const MAX_RECIBOS_LOTE = 300;

export async function recibosLotePdf(actor: Usuario, idempresa: number, id: bigint, ip?: string | null) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  if (liq.estado !== "CERRADA") throw new ServiceError("Los recibos se emiten al cerrar la liquidación", 409);
  const filas = await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: id, estado: "CALCULADO", recibo: { isNot: null } }, include: { items: true, recibo: true, liquidacion: true }, orderBy: { nrolegajo: "asc" } });
  if (filas.length === 0) throw noEncontrado("Recibos");
  if (filas.length > MAX_RECIBOS_LOTE) throw new ServiceError(`Son ${filas.length} recibos: el lote admite hasta ${MAX_RECIBOS_LOTE}. Descargalos por legajo`, 400);
  await registrarConsultaSensible(actor, "Recibos", id, { idempresa, entidadNombre: `Lote de ${filas.length} recibos`, que: "ver_recibos_lote", ip });
  return { pdf: await generarPdf(filas.map(datosDeRecibo)), nombre: `recibos-${liq.periodo.anio}-${String(liq.periodo.mes).padStart(2, "0")}.pdf` };
}

export async function resumenLiquidacion(idempresa: number, id: bigint) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  const filas = await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: id, estado: "CALCULADO" }, select: { idliquidacionlegajo: true, condicionesSnapshot: true, totalRemunerativo: true, totalNoRemunerativo: true, totalDescuentos: true, neto: true, totalContribuciones: true } });
  const items = await prisma.liquidacionItem.groupBy({
    by: ["codigo", "descripcion", "tipo"],
    where: { liquidacionLegajo: { idliquidacion: id, estado: "CALCULADO" } },
    _sum: { importe: true },
    _count: true,
    orderBy: { codigo: "asc" },
  });
  const centros = new Map<string, { legajos: number; remunerativo: Decimal; noRemunerativo: Decimal; descuentos: Decimal; neto: Decimal; contribuciones: Decimal }>();
  let tot = { remunerativo: new Decimal(0), noRemunerativo: new Decimal(0), descuentos: new Decimal(0), neto: new Decimal(0), contribuciones: new Decimal(0) };
  for (const f of filas) {
    const cc = ((f.condicionesSnapshot as any)?.centroCosto?.codigo as string | undefined) ?? "(sin centro de costo)";
    const acum = centros.get(cc) ?? { legajos: 0, remunerativo: new Decimal(0), noRemunerativo: new Decimal(0), descuentos: new Decimal(0), neto: new Decimal(0), contribuciones: new Decimal(0) };
    acum.legajos++;
    acum.remunerativo = acum.remunerativo.plus(txt(f.totalRemunerativo));
    acum.noRemunerativo = acum.noRemunerativo.plus(txt(f.totalNoRemunerativo));
    acum.descuentos = acum.descuentos.plus(txt(f.totalDescuentos));
    acum.neto = acum.neto.plus(txt(f.neto));
    acum.contribuciones = acum.contribuciones.plus(txt(f.totalContribuciones));
    centros.set(cc, acum);
    tot = { remunerativo: tot.remunerativo.plus(txt(f.totalRemunerativo)), noRemunerativo: tot.noRemunerativo.plus(txt(f.totalNoRemunerativo)), descuentos: tot.descuentos.plus(txt(f.totalDescuentos)), neto: tot.neto.plus(txt(f.neto)), contribuciones: tot.contribuciones.plus(txt(f.totalContribuciones)) };
  }
  const cvt = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v instanceof Decimal ? aTexto(v) : v]));
  return {
    idliquidacion: id,
    estado: liq.estado,
    legajos: filas.length,
    totales: { ...cvt(tot), costoLaboral: aTexto(tot.remunerativo.plus(tot.noRemunerativo).plus(tot.contribuciones)) },
    porConcepto: items.map((i) => ({ codigo: i.codigo, descripcion: i.descripcion, tipo: i.tipo, legajos: i._count, total: txt(i._sum.importe) })),
    porCentroCosto: [...centros.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([centroCosto, v]) => ({ centroCosto, ...cvt(v), costoLaboral: aTexto(v.remunerativo.plus(v.noRemunerativo).plus(v.contribuciones)) })),
  };
}

// Excel: legajo por legajo, por concepto y por centro de costo. Los importes van como número
// (Excel no tiene decimal exacto: con 2 decimales y montos de nómina es exacto en la práctica).
// Las celdas de texto son texto: un apellido que empiece con "=" no se ejecuta como fórmula.
export async function exportarXlsx(actor: Usuario, idempresa: number, id: bigint, ip?: string | null) {
  const liq = await liquidacionDeEmpresa(idempresa, id);
  const resumen = await resumenLiquidacion(idempresa, id);
  const filas = await prisma.liquidacionLegajo.findMany({ where: { idliquidacion: id }, orderBy: { nrolegajo: "asc" }, include: { recibo: { select: { numero: true } } } });
  await registrarConsultaSensible(actor, "Liquidaciones", id, { idempresa, entidadNombre: `Exportación ${etiquetaPeriodo(liq.periodo)} nº ${liq.nro}`, que: "exportar_liquidacion", ip });

  const wb = new ExcelJS.Workbook();
  wb.creator = "VETRIA";
  const dinero = (v: string) => Number(v);
  const formato = "#,##0.00";
  const hoja = (nombre: string, columnas: Array<{ header: string; key: string; width: number; money?: boolean }>) => {
    const ws = wb.addWorksheet(nombre);
    ws.columns = columnas.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.money ? { numFmt: formato } : {} }));
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    return ws;
  };
  const wsL = hoja("Legajos", [
    { header: "Legajo", key: "nro", width: 9 }, { header: "Apellido y nombre", key: "nombre", width: 32 }, { header: "CUIL", key: "cuil", width: 14 }, { header: "Estado", key: "estado", width: 12 },
    { header: "Remunerativo", key: "rem", width: 16, money: true }, { header: "No remunerativo", key: "norem", width: 16, money: true }, { header: "Descuentos", key: "desc", width: 16, money: true },
    { header: "Neto", key: "neto", width: 16, money: true }, { header: "Contribuciones", key: "contrib", width: 16, money: true }, { header: "Recibo", key: "recibo", width: 10 },
  ]);
  for (const f of filas) wsL.addRow({ nro: f.nrolegajo, nombre: f.apellidoNombre, cuil: f.cuil, estado: f.estado, rem: dinero(txt(f.totalRemunerativo)), norem: dinero(txt(f.totalNoRemunerativo)), desc: dinero(txt(f.totalDescuentos)), neto: dinero(txt(f.neto)), contrib: dinero(txt(f.totalContribuciones)), recibo: f.recibo?.numero ?? null });
  const wsC = hoja("Conceptos", [{ header: "Código", key: "codigo", width: 10 }, { header: "Concepto", key: "desc", width: 36 }, { header: "Tipo", key: "tipo", width: 18 }, { header: "Legajos", key: "n", width: 10 }, { header: "Total", key: "total", width: 18, money: true }]);
  for (const c of resumen.porConcepto) wsC.addRow({ codigo: c.codigo, desc: c.descripcion, tipo: c.tipo, n: c.legajos, total: dinero(c.total) });
  const wsK = hoja("Centros de costo", [
    { header: "Centro de costo", key: "cc", width: 24 }, { header: "Legajos", key: "n", width: 10 }, { header: "Remunerativo", key: "rem", width: 16, money: true }, { header: "No remunerativo", key: "norem", width: 16, money: true },
    { header: "Descuentos", key: "desc", width: 16, money: true }, { header: "Neto", key: "neto", width: 16, money: true }, { header: "Contribuciones", key: "contrib", width: 16, money: true }, { header: "Costo laboral", key: "costo", width: 16, money: true },
  ]);
  for (const k of resumen.porCentroCosto as any[]) wsK.addRow({ cc: k.centroCosto, n: k.legajos, rem: dinero(k.remunerativo), norem: dinero(k.noRemunerativo), desc: dinero(k.descuentos), neto: dinero(k.neto), contrib: dinero(k.contribuciones), costo: dinero(k.costoLaboral) });
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), nombre: `liquidacion-${liq.periodo.anio}-${String(liq.periodo.mes).padStart(2, "0")}-${liq.nro}.xlsx` };
}
