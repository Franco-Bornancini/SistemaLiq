import { createHash } from "node:crypto";
import { Prisma, type EstadoNovedad, type Usuario } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { periodoDeEmpresa } from "./periodos.service";
import { validarValores } from "./novedades.service";
import { leerPlanilla } from "../importacion/lector";
import { ErrorCelda, parsearFecha, parsearNumero, soloDigitos } from "../importacion/valores";
import { noEncontrado, ServiceError } from "../utils/errores";

const MAX_NOVEDADES = 20000; // candidatas por importación
const MAX_ERRORES_GUARDADOS = 2000;
const HORAS_ALTAS = 100; // advertencia, no error

// ---------------------------------------------------------------------------
// Mapeos: cómo se lee la planilla de CADA empresa (cada cliente manda la suya)
// ---------------------------------------------------------------------------

export const mapeoSchema = z.object({
  // Con qué se identifica al legajo en cada fila.
  legajoPor: z.enum(["nrolegajo", "cuil", "dni"]),
  columnaLegajo: z.string().trim().min(1),
  // Cada columna de la planilla produce novedades de UN tipo (el valor va a cantidad
  // o a importe según la unidad del tipo). Una celda vacía o en 0 no genera nada.
  columnas: z
    .array(z.object({ encabezado: z.string().trim().min(1), tipo: z.string().trim().min(1) }))
    .min(1)
    .max(40),
  // Para los tipos que piden rango (licencias): columnas con desde y hasta.
  columnaDesde: z.string().trim().min(1).nullish(),
  columnaHasta: z.string().trim().min(1).nullish(),
});
export type Mapeo = z.infer<typeof mapeoSchema>;

export interface MapeoInput {
  nmmapeo: string;
  formato: "XLSX" | "CSV";
  hoja?: string | null;
  filaEncabezado?: number;
  mapeo: unknown;
}

async function tiposPorCodigo(idempresa: number) {
  const tipos = await prisma.tipoNovedad.findMany({ where: { deletedAt: null, activo: true, OR: [{ idempresa: null }, { idempresa }] } });
  const mapa = new Map<string, (typeof tipos)[number]>();
  // Un tipo propio de la empresa pisa al de sistema con el mismo código.
  for (const t of tipos.sort((a, b) => (a.idempresa === null ? -1 : 1) - (b.idempresa === null ? -1 : 1))) mapa.set(t.codigo, t);
  return mapa;
}

async function validarMapeo(idempresa: number, mapeo: Mapeo) {
  const tipos = await tiposPorCodigo(idempresa);
  const desconocidos = mapeo.columnas.filter((c) => !tipos.has(c.tipo)).map((c) => c.tipo);
  if (desconocidos.length) throw new ServiceError(`Tipos de novedad inexistentes: ${[...new Set(desconocidos)].join(", ")}`, 400);
  const enc = mapeo.columnas.map((c) => c.encabezado.toLowerCase());
  if (new Set(enc).size !== enc.length) throw new ServiceError("Una misma columna está asignada dos veces", 400);
  if (enc.includes(mapeo.columnaLegajo.toLowerCase())) throw new ServiceError("La columna del legajo no puede ser también una de novedades", 400);
  const necesitaRango = mapeo.columnas.some((c) => tipos.get(c.tipo)!.requiereRango);
  if (necesitaRango && (!mapeo.columnaDesde || !mapeo.columnaHasta)) {
    throw new ServiceError("Hay tipos que requieren rango de fechas: indicá las columnas 'desde' y 'hasta'", 400);
  }
}

export async function listarMapeos(idempresa: number) {
  return prisma.importacionMapeo.findMany({ where: { idempresa, deletedAt: null }, orderBy: { nmmapeo: "asc" } });
}

export async function guardarMapeo(actor: Usuario, idempresa: number, input: MapeoInput, idmapeo?: bigint) {
  const mapeo = mapeoSchema.parse(input.mapeo);
  await validarMapeo(idempresa, mapeo);
  const dup = await prisma.importacionMapeo.findFirst({ where: { idempresa, nmmapeo: input.nmmapeo, deletedAt: null, ...(idmapeo ? { idimportacionmapeo: { not: idmapeo } } : {}) } });
  if (dup) throw new ServiceError("Ya existe un mapeo con ese nombre", 409);
  if (idmapeo !== undefined && !(await prisma.importacionMapeo.findFirst({ where: { idimportacionmapeo: idmapeo, idempresa, deletedAt: null } }))) throw noEncontrado("Mapeo");
  const datos = { nmmapeo: input.nmmapeo, formato: input.formato, hoja: input.hoja?.trim() || null, filaEncabezado: input.filaEncabezado ?? 1, mapeo: mapeo as unknown as Prisma.InputJsonValue };
  return prisma.$transaction(async (tx) => {
    const m = idmapeo === undefined ? await tx.importacionMapeo.create({ data: { idempresa, ...datos } }) : await tx.importacionMapeo.update({ where: { idimportacionmapeo: idmapeo }, data: datos });
    await registrarActividad(tx, actor, idmapeo === undefined ? "ALTA" : "MODIFICACION", "Importaciones", m.idimportacionmapeo, { idempresa, entidadNombre: `Mapeo: ${m.nmmapeo}` });
    return m;
  });
}

export async function eliminarMapeo(actor: Usuario, idempresa: number, idmapeo: bigint) {
  const m = await prisma.importacionMapeo.findFirst({ where: { idimportacionmapeo: idmapeo, idempresa, deletedAt: null } });
  if (!m) throw noEncontrado("Mapeo");
  await prisma.$transaction(async (tx) => {
    await tx.importacionMapeo.update({ where: { idimportacionmapeo: idmapeo }, data: { deletedAt: new Date(), activo: false } });
    await registrarActividad(tx, actor, "BAJA", "Importaciones", idmapeo, { idempresa, entidadNombre: `Mapeo: ${m.nmmapeo}` });
  });
}

// ---------------------------------------------------------------------------
// Vista previa
// ---------------------------------------------------------------------------

interface ErrorFila {
  fila: number;
  columna: string | null;
  severidad: "ERROR" | "ADVERTENCIA";
  codigo: string;
  mensaje: string;
  valor: string | null;
}

interface Candidata {
  fila: number;
  idlegajo: string;
  idtiponovedad: number;
  cantidad: string | null;
  importe: string | null;
  fechaDesde: string | null;
  fechaHasta: string | null;
  estado: "CARGADA" | "OBSERVADA";
  observacion: string | null;
}

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const recortar = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 100));
// El nombre del archivo es dato del usuario: solo el nombre base, sin rutas ni controles.
const nombreSeguro = (n: string) => n.replace(/^.*[\\/]/, "").replace(/[\x00-\x1f]/g, "").slice(0, 200) || "planilla";

export async function previsualizar(
  actor: Usuario,
  idempresa: number,
  input: { idperiodo: bigint; idmapeo: bigint; archivo: { buffer: Buffer; nombre: string } }
) {
  const periodo = await periodoDeEmpresa(idempresa, input.idperiodo);
  if (periodo.estado === "CERRADO") throw new ServiceError("El período está cerrado: no se pueden importar novedades", 409);
  const m = await prisma.importacionMapeo.findFirst({ where: { idimportacionmapeo: input.idmapeo, idempresa, deletedAt: null, activo: true } });
  if (!m) throw noEncontrado("Mapeo");
  const mapeo = mapeoSchema.parse(m.mapeo);

  const sha256 = createHash("sha256").update(input.archivo.buffer).digest("hex");
  const repetido = await prisma.importacion.findFirst({ where: { idempresa, idperiodo: input.idperiodo, sha256, estado: "CONFIRMADA" } });
  if (repetido) throw new ServiceError("Este mismo archivo ya se importó en este período (importación " + repetido.idimportacion + ")", 409);

  const planilla = await leerPlanilla(input.archivo.buffer, input.archivo.nombre, { hoja: m.hoja, filaEncabezado: m.filaEncabezado });
  const porNombre = new Map(planilla.encabezados.map((h) => [h.toLowerCase(), h]));
  const buscar = (nombre: string) => porNombre.get(nombre.toLowerCase());
  const faltan = [mapeo.columnaLegajo, ...mapeo.columnas.map((c) => c.encabezado), ...(mapeo.columnaDesde ? [mapeo.columnaDesde] : []), ...(mapeo.columnaHasta ? [mapeo.columnaHasta] : [])].filter((c) => !buscar(c));
  if (faltan.length) throw new ServiceError(`La planilla no tiene las columnas: ${faltan.join(", ")}. Tiene: ${planilla.encabezados.join(", ")}`, 400);

  // Todo lo que hace falta para validar en memoria (una consulta por cosa, no por fila).
  const tipos = await tiposPorCodigo(idempresa);
  const legajos = await prisma.legajo.findMany({
    where: { idempresa, deletedAt: null },
    select: { idlegajo: true, nrolegajo: true, fechaIngreso: true, fechaEgreso: true, persona: { select: { cuil: true, nroDocumento: true } } },
  });
  const clave = (l: (typeof legajos)[number]) => (mapeo.legajoPor === "nrolegajo" ? String(l.nrolegajo) : mapeo.legajoPor === "cuil" ? l.persona.cuil : l.persona.nroDocumento.replace(/\D/g, ""));
  const indice = new Map<string, typeof legajos>();
  for (const l of legajos) indice.set(clave(l), [...(indice.get(clave(l)) ?? []), l]);
  const existentes = new Set(
    (await prisma.novedad.findMany({ where: { idempresa, idperiodo: input.idperiodo, deletedAt: null }, select: { idlegajo: true, idtiponovedad: true } })).map((n) => `${n.idlegajo}:${n.idtiponovedad}`)
  );

  const errores: ErrorFila[] = [];
  const candidatas: Candidata[] = [];
  const vistosEnArchivo = new Set<string>();
  const filasConError = new Set<number>();
  const filasObservadas = new Set<number>();
  let filasOk = 0;

  for (const { fila, celdas } of planilla.filas) {
    const propias: ErrorFila[] = [];
    const err = (columna: string | null, codigo: string, mensaje: string, valor: unknown, severidad: "ERROR" | "ADVERTENCIA" = "ERROR") =>
      propias.push({ fila, columna, severidad, codigo, mensaje, valor: recortar(valor) });

    const colLegajo = buscar(mapeo.columnaLegajo)!;
    let legajo: (typeof legajos)[number] | undefined;
    try {
      const id = soloDigitos(celdas[colLegajo]);
      if (id === null) err(colLegajo, "LEGAJO_VACIO", "La fila no tiene legajo", null);
      else {
        const hallados = indice.get(mapeo.legajoPor === "nrolegajo" ? String(Number(id)) : id) ?? [];
        if (hallados.length === 0) err(colLegajo, "LEGAJO_INEXISTENTE", `No existe un legajo con ${mapeo.legajoPor === "nrolegajo" ? "número" : mapeo.legajoPor.toUpperCase()} ${id} en esta empresa`, celdas[colLegajo]);
        else if (hallados.length > 1) err(colLegajo, "LEGAJO_AMBIGUO", `Hay ${hallados.length} legajos con ese ${mapeo.legajoPor.toUpperCase()}: identificá por número de legajo`, celdas[colLegajo]);
        else legajo = hallados[0];
      }
    } catch (e) {
      if (!(e instanceof ErrorCelda)) throw e;
      err(colLegajo, e.codigo, e.message, celdas[colLegajo]);
    }

    // Rango de fechas de la fila (solo lo usan los tipos que lo piden).
    let desde: Date | null = null;
    let hasta: Date | null = null;
    for (const [col, destino] of [[mapeo.columnaDesde, "desde"], [mapeo.columnaHasta, "hasta"]] as const) {
      if (!col) continue;
      try {
        const f = parsearFecha(celdas[buscar(col)!]);
        if (destino === "desde") desde = f;
        else hasta = f;
      } catch (e) {
        if (!(e instanceof ErrorCelda)) throw e;
        err(buscar(col)!, e.codigo, e.message, celdas[buscar(col)!]);
      }
    }

    const deLaFila: Candidata[] = [];
    const advertencias: string[] = [];
    for (const col of mapeo.columnas) {
      const nombreCol = buscar(col.encabezado)!;
      const tipo = tipos.get(col.tipo)!;
      let numero: string | null;
      try {
        numero = parsearNumero(celdas[nombreCol]);
      } catch (e) {
        if (!(e instanceof ErrorCelda)) throw e;
        err(nombreCol, e.codigo, e.message, celdas[nombreCol]);
        continue;
      }
      if (numero === null || Number(numero) === 0) continue; // vacío o 0: no hay novedad
      if (!legajo) continue; // ya se informó el error del legajo
      const porImporte = tipo.unidad === "IMPORTE";
      try {
        const rango = tipo.requiereRango ? { fechaDesde: desde, fechaHasta: hasta } : {};
        const { cantidad, importe } = validarValores(tipo, legajo, { cantidad: porImporte ? null : numero, importe: porImporte ? numero : null, ...rango, estado: "CARGADA" }, periodo);
        const k = `${legajo.idlegajo}:${tipo.idtiponovedad}`;
        const obs: string[] = [];
        if (existentes.has(k)) obs.push("Ya hay una novedad de este tipo para el legajo en el período");
        if (vistosEnArchivo.has(k)) obs.push("El legajo aparece más de una vez con este tipo en la planilla");
        if (tipo.unidad === "HORAS" && Number(cantidad) > HORAS_ALTAS) obs.push(`Cantidad alta de horas (${cantidad})`);
        vistosEnArchivo.add(k);
        for (const o of obs) {
          advertencias.push(o);
          err(nombreCol, o.startsWith("Ya hay") || o.includes("más de una vez") ? "DUPLICADO" : "VALOR_ALTO", o, celdas[nombreCol], "ADVERTENCIA");
        }
        deLaFila.push({
          fila,
          idlegajo: legajo.idlegajo.toString(),
          idtiponovedad: tipo.idtiponovedad,
          cantidad,
          importe,
          fechaDesde: tipo.requiereRango ? dia(desde) : null,
          fechaHasta: tipo.requiereRango ? dia(hasta) : null,
          estado: obs.length ? "OBSERVADA" : "CARGADA",
          observacion: obs.length ? `Importación: ${obs.join("; ")}` : null,
        });
      } catch (e) {
        if (!(e instanceof ServiceError)) throw e;
        err(nombreCol, "VALIDACION", e.message, celdas[nombreCol]);
      }
    }

    const tieneError = propias.some((p) => p.severidad === "ERROR");
    // Una fila con algún error no importa NADA (ni siquiera sus columnas buenas): se corrige y se vuelve a subir.
    if (tieneError) filasConError.add(fila);
    else {
      candidatas.push(...deLaFila);
      if (advertencias.length) filasObservadas.add(fila);
      else filasOk++;
    }
    errores.push(...propias);
    if (candidatas.length > MAX_NOVEDADES) throw new ServiceError(`La planilla genera más de ${MAX_NOVEDADES} novedades: dividila en partes`, 400);
  }

  const imp = await prisma.$transaction(async (tx) => {
    const creada = await tx.importacion.create({
      data: {
        idempresa,
        idperiodo: input.idperiodo,
        idimportacionmapeo: m.idimportacionmapeo,
        nmarchivo: nombreSeguro(input.archivo.nombre),
        sha256,
        estado: "VISTA_PREVIA",
        filasTotal: planilla.filas.length,
        filasOk,
        filasObservadas: filasObservadas.size,
        filasError: filasConError.size,
        idusuario: actor.idusuario,
        vistaPrevia: { novedades: candidatas } as unknown as Prisma.InputJsonValue,
      },
    });
    const aGuardar = [...errores.filter((e) => e.severidad === "ERROR"), ...errores.filter((e) => e.severidad === "ADVERTENCIA")].slice(0, MAX_ERRORES_GUARDADOS);
    if (aGuardar.length) {
      await tx.importacionError.createMany({ data: aGuardar.map((e) => ({ idimportacion: creada.idimportacion, ...e })) });
    }
    return creada;
  });

  return {
    idimportacion: imp.idimportacion,
    estado: imp.estado,
    filasTotal: imp.filasTotal,
    filasOk: imp.filasOk,
    filasObservadas: imp.filasObservadas,
    filasError: imp.filasError,
    novedadesAImportar: candidatas.length,
    erroresTruncados: errores.length > MAX_ERRORES_GUARDADOS,
    errores: errores.filter((e) => e.severidad === "ERROR").slice(0, 100),
    advertencias: errores.filter((e) => e.severidad === "ADVERTENCIA").slice(0, 100),
  };
}

// ---------------------------------------------------------------------------
// Confirmar, descartar, deshacer, consultar
// ---------------------------------------------------------------------------

async function importacionDeEmpresa(idempresa: number, id: bigint) {
  const i = await prisma.importacion.findFirst({ where: { idimportacion: id, idempresa } });
  if (!i) throw noEncontrado("Importación");
  return i;
}

export async function confirmar(actor: Usuario, idempresa: number, id: bigint, opciones: { omitirErrores?: boolean } = {}) {
  const imp = await importacionDeEmpresa(idempresa, id);
  if (imp.estado !== "VISTA_PREVIA") throw new ServiceError(`La importación está en estado ${imp.estado}: solo se confirma una vista previa`, 409);
  const periodo = await periodoDeEmpresa(idempresa, imp.idperiodo);
  if (periodo.estado === "CERRADO") throw new ServiceError("El período se cerró mientras tanto: no se pueden importar novedades", 409);
  if (imp.filasError > 0 && !opciones.omitirErrores) {
    throw new ServiceError(`Hay ${imp.filasError} fila(s) con errores. Corregí la planilla y volvé a subirla, o confirmá omitiendo esas filas`, 409);
  }
  const candidatas = ((imp.vistaPrevia as { novedades?: Candidata[] } | null)?.novedades ?? []) as Candidata[];
  if (candidatas.length === 0) throw new ServiceError("No hay novedades para importar", 409);

  return prisma.$transaction(
    async (tx) => {
      // Reserva atómica: dos confirmaciones simultáneas no duplican las novedades.
      const reservada = await tx.importacion.updateMany({
        where: { idimportacion: id, estado: "VISTA_PREVIA" },
        data: { estado: "CONFIRMADA", confirmadaAt: new Date(), vistaPrevia: Prisma.DbNull },
      });
      if (reservada.count === 0) throw new ServiceError("La importación ya fue confirmada", 409);
      for (let i = 0; i < candidatas.length; i += 2000) {
        await tx.novedad.createMany({
          data: candidatas.slice(i, i + 2000).map((c) => ({
            idempresa,
            idperiodo: imp.idperiodo,
            idlegajo: BigInt(c.idlegajo),
            idtiponovedad: c.idtiponovedad,
            cantidad: c.cantidad,
            importe: c.importe,
            fechaDesde: c.fechaDesde ? new Date(c.fechaDesde) : null,
            fechaHasta: c.fechaHasta ? new Date(c.fechaHasta) : null,
            estado: c.estado as EstadoNovedad,
            observacion: c.observacion,
            idimportacion: id,
            filaImportacion: c.fila,
            idusuarioCarga: imp.idusuario,
          })),
        });
      }
      await registrarActividad(tx, actor, "IMPORTACION", "Importaciones", id, {
        idempresa,
        entidadNombre: `Importación de ${imp.nmarchivo}`,
        cambios: { accion: "confirmar", novedades: candidatas.length, filasOmitidas: imp.filasError, observadas: candidatas.filter((c) => c.estado === "OBSERVADA").length },
      });
      return { novedadesCreadas: candidatas.length, observadas: candidatas.filter((c) => c.estado === "OBSERVADA").length, filasOmitidas: imp.filasError };
    },
    { timeout: 120_000, maxWait: 15_000 }
  );
}

export async function descartar(actor: Usuario, idempresa: number, id: bigint) {
  const imp = await importacionDeEmpresa(idempresa, id);
  if (imp.estado !== "VISTA_PREVIA") throw new ServiceError("Solo se descarta una vista previa sin confirmar", 409);
  await prisma.$transaction(async (tx) => {
    await tx.importacion.update({ where: { idimportacion: id }, data: { estado: "DESHECHA", deshechaAt: new Date(), vistaPrevia: Prisma.DbNull } });
    await registrarActividad(tx, actor, "IMPORTACION", "Importaciones", id, { idempresa, entidadNombre: `Importación de ${imp.nmarchivo}`, cambios: { accion: "descartar" } });
  });
}

// Deshace una importación COMPLETA. Si alguna de sus novedades ya se aprobó no se
// deshace sola: alguien revisó ese dato, así que primero se devuelve a revisión.
export async function deshacer(actor: Usuario, idempresa: number, id: bigint) {
  const imp = await importacionDeEmpresa(idempresa, id);
  if (imp.estado !== "CONFIRMADA") throw new ServiceError("Solo se deshace una importación confirmada", 409);
  const periodo = await periodoDeEmpresa(idempresa, imp.idperiodo);
  if (periodo.estado === "CERRADO") throw new ServiceError("El período está cerrado: reabrilo para deshacer la importación", 409);
  const aprobadas = await prisma.novedad.count({ where: { idimportacion: id, deletedAt: null, estado: "APROBADA" } });
  if (aprobadas > 0) throw new ServiceError(`${aprobadas} novedad(es) de esta importación ya están aprobadas: devolvelas a revisión antes de deshacer`, 409);
  return prisma.$transaction(
    async (tx) => {
      const r = await tx.novedad.updateMany({ where: { idimportacion: id, deletedAt: null }, data: { deletedAt: new Date() } });
      await tx.importacion.update({ where: { idimportacion: id }, data: { estado: "DESHECHA", deshechaAt: new Date() } });
      await registrarActividad(tx, actor, "IMPORTACION", "Importaciones", id, { idempresa, entidadNombre: `Importación de ${imp.nmarchivo}`, cambios: { accion: "deshacer", novedadesBorradas: r.count } });
      return { novedadesBorradas: r.count };
    },
    { timeout: 120_000, maxWait: 15_000 }
  );
}

export async function listarImportaciones(idempresa: number, idperiodo?: bigint) {
  return prisma.importacion.findMany({
    where: { idempresa, ...(idperiodo ? { idperiodo } : {}) },
    orderBy: { idimportacion: "desc" },
    take: 200,
    select: {
      idimportacion: true, idperiodo: true, nmarchivo: true, estado: true, filasTotal: true, filasOk: true, filasObservadas: true, filasError: true,
      idusuario: true, confirmadaAt: true, deshechaAt: true, createdAt: true, usuario: { select: { nombreCompleto: true, nmusuario: true } },
    },
  });
}

export async function obtenerImportacion(idempresa: number, id: bigint, opciones: { severidad?: "ERROR" | "ADVERTENCIA"; pagina?: number } = {}) {
  const imp = await prisma.importacion.findFirst({
    where: { idimportacion: id, idempresa },
    select: {
      idimportacion: true, idperiodo: true, nmarchivo: true, estado: true, filasTotal: true, filasOk: true, filasObservadas: true, filasError: true,
      confirmadaAt: true, deshechaAt: true, createdAt: true, idusuario: true,
    },
  });
  if (!imp) throw noEncontrado("Importación");
  const limite = 100;
  const where = { idimportacion: id, ...(opciones.severidad ? { severidad: opciones.severidad } : {}) };
  const [total, errores] = await Promise.all([
    prisma.importacionError.count({ where }),
    prisma.importacionError.findMany({ where, orderBy: [{ fila: "asc" }, { idimportacionerror: "asc" }], skip: ((opciones.pagina ?? 1) - 1) * limite, take: limite }),
  ]);
  return { ...imp, errores: { total, items: errores } };
}
