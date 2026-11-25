import { Prisma, type Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad, registrarConsultaSensible } from "./auditoria.service";
import { noEncontrado, ServiceError } from "../utils/errores";
import { cifrar, descifrar, mascara } from "../utils/cifrado";
import { bancoDeCbu, cbuValido } from "../validators/cbu";

type Tx = Prisma.TransactionClient;

const DIA = 24 * 60 * 60 * 1000;
export const sumarDias = (f: Date, n: number) => new Date(f.getTime() + n * DIA);
const hoyUtc = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
};

// ---------------------------------------------------------------------------
// Tipos de entrada (los valida Zod en las rutas)
// ---------------------------------------------------------------------------

export interface PersonaInput {
  apellido: string;
  nombre: string;
  tipoDocumento?: string;
  nroDocumento: string;
  cuil: string;
  fechaNacimiento?: Date | null;
  sexo?: string | null;
  idestadocivil?: number | null;
  idnacionalidad?: bigint | null;
  calle?: string | null;
  calleNumero?: string | null;
  callePiso?: string | null;
  calleDpto?: string | null;
  codpostal?: string | null;
  idprovincia?: bigint | null;
  idlocalidad?: bigint | null;
  telefono?: string | null;
  email?: string | null;
}

export interface CondicionInput {
  vigenteDesde: Date;
  idconvenio?: number | null;
  idcategoria?: number | null;
  idpuesto?: bigint | null;
  modalidad?: Prisma.LegajoCondicionUncheckedCreateInput["modalidad"];
  jornada?: Prisma.LegajoCondicionUncheckedCreateInput["jornada"];
  horasSemanales?: string | null;
  tipoRemuneracion?: Prisma.LegajoCondicionUncheckedCreateInput["tipoRemuneracion"];
  remuneracion?: string | null;
  idestablecimiento?: bigint | null;
  idcentrocosto?: bigint | null;
  idobrasocial?: number | null;
  idsindicato?: number | null;
  afiliadoSindical?: boolean;
  motivoCambio?: string | null;
}

export interface LegajoInput {
  nrolegajo?: number;
  fechaIngreso: Date;
  fechaAntiguedad?: Date | null;
  obs?: string | null;
}

const CAMPOS_PERSONA = [
  "apellido", "nombre", "tipoDocumento", "nroDocumento", "cuil", "fechaNacimiento", "sexo", "idestadocivil", "idnacionalidad",
  "calle", "calleNumero", "callePiso", "calleDpto", "codpostal", "idprovincia", "idlocalidad", "telefono", "email",
];

const nombreCompleto = (p: { apellido: string; nombre: string }) => `${p.apellido}, ${p.nombre}`;

// Normaliza a null los vacíos (mismo criterio al escribir y al comparar para la auditoría).
function datosPersona(p: PersonaInput) {
  const v = (x: string | null | undefined) => (x === undefined || x === null || x.trim() === "" ? null : x.trim());
  return {
    apellido: p.apellido.trim(),
    nombre: p.nombre.trim(),
    tipoDocumento: p.tipoDocumento?.trim() || "DNI",
    nroDocumento: p.nroDocumento.trim(),
    cuil: p.cuil,
    fechaNacimiento: p.fechaNacimiento ?? null,
    sexo: v(p.sexo),
    idestadocivil: p.idestadocivil ?? null,
    idnacionalidad: p.idnacionalidad ?? null,
    calle: v(p.calle),
    calleNumero: v(p.calleNumero),
    callePiso: v(p.callePiso),
    calleDpto: v(p.calleDpto),
    codpostal: v(p.codpostal),
    idpais: p.idnacionalidad ? 1n : null,
    idprovincia: p.idprovincia ?? null,
    idlocalidad: p.idlocalidad ?? null,
    telefono: v(p.telefono),
    email: v(p.email),
  };
}

// ---------------------------------------------------------------------------
// Validación de referencias: lo propio de la empresa tiene que ser de ESA empresa
// ---------------------------------------------------------------------------

async function validarCondicion(tx: Tx, idempresa: number, c: CondicionInput) {
  const falla = (msg: string) => new ServiceError(msg, 400);
  if (c.idcategoria && !c.idconvenio) throw falla("Para elegir categoría hay que elegir convenio");
  if (c.idconvenio) {
    const conv = await tx.convenio.findFirst({ where: { idconvenio: c.idconvenio, deletedAt: null } });
    if (!conv) throw falla("El convenio no existe");
  }
  if (c.idcategoria) {
    const cat = await tx.convenioCategoria.findFirst({ where: { idcategoria: c.idcategoria, idconvenio: c.idconvenio!, deletedAt: null } });
    if (!cat) throw falla("La categoría no pertenece a ese convenio");
  }
  if (c.idpuesto && !(await tx.puesto.findFirst({ where: { idpuesto: c.idpuesto, idempresa, deletedAt: null } }))) throw falla("El puesto no existe en esta empresa");
  if (c.idcentrocosto && !(await tx.centroCosto.findFirst({ where: { idcentrocosto: c.idcentrocosto, idempresa, deletedAt: null } }))) throw falla("El centro de costo no existe en esta empresa");
  if (c.idestablecimiento && !(await tx.establecimiento.findFirst({ where: { idestablecimiento: c.idestablecimiento, idempresa, deletedAt: null } }))) throw falla("El establecimiento no existe en esta empresa");
  if (c.idobrasocial && !(await tx.obraSocial.findFirst({ where: { idobrasocial: c.idobrasocial, deletedAt: null } }))) throw falla("La obra social no existe");
  if (c.idsindicato && !(await tx.sindicato.findFirst({ where: { idsindicato: c.idsindicato, deletedAt: null } }))) throw falla("El sindicato no existe");
  if (c.tipoRemuneracion === "MENSUAL" || c.remuneracion) {
    if (c.remuneracion && Number(c.remuneracion) < 0) throw falla("La remuneración no puede ser negativa");
  }
}

const datosCondicion = (c: CondicionInput) => ({
  vigenteDesde: c.vigenteDesde,
  idconvenio: c.idconvenio ?? null,
  idcategoria: c.idcategoria ?? null,
  idpuesto: c.idpuesto ?? null,
  ...(c.modalidad ? { modalidad: c.modalidad } : {}),
  ...(c.jornada ? { jornada: c.jornada } : {}),
  horasSemanales: c.horasSemanales ?? null,
  ...(c.tipoRemuneracion ? { tipoRemuneracion: c.tipoRemuneracion } : {}),
  remuneracion: c.remuneracion ?? null,
  idestablecimiento: c.idestablecimiento ?? null,
  idcentrocosto: c.idcentrocosto ?? null,
  idobrasocial: c.idobrasocial ?? null,
  idsindicato: c.idsindicato ?? null,
  afiliadoSindical: c.afiliadoSindical ?? false,
  motivoCambio: c.motivoCambio ?? null,
});

// Historial, no sobrescritura: la condición nueva se agrega y a la anterior se le
// cierra la vigencia el día previo. Dentro de la transacción del llamador.
async function insertarCondicion(tx: Tx, idempresa: number, idlegajo: bigint, c: CondicionInput, fechaEgreso?: Date | null) {
  await validarCondicion(tx, idempresa, c);
  if (fechaEgreso && c.vigenteDesde > fechaEgreso) throw new ServiceError("La condición no puede empezar después del egreso", 400);
  const ultima = await tx.legajoCondicion.findFirst({ where: { idlegajo, deletedAt: null }, orderBy: { vigenteDesde: "desc" } });
  if (ultima) {
    if (ultima.vigenteDesde >= c.vigenteDesde) {
      throw new ServiceError("Ya hay una condición que empieza en esa fecha o después: el historial solo se extiende hacia adelante", 409);
    }
    if (ultima.vigenteHasta === null || ultima.vigenteHasta >= c.vigenteDesde) {
      await tx.legajoCondicion.update({ where: { idlegajocondicion: ultima.idlegajocondicion }, data: { vigenteHasta: sumarDias(c.vigenteDesde, -1) } });
    }
  }
  return tx.legajoCondicion.create({ data: { idlegajo, idempresa, ...datosCondicion(c) } });
}

// ---------------------------------------------------------------------------
// Lecturas
// ---------------------------------------------------------------------------

export interface FiltroLegajos {
  q?: string;
  estado?: "activos" | "egresados" | "todos";
  pagina?: number;
  limite?: number;
}

function quitarRemuneracion<T extends { remuneracion?: unknown }>(c: T, ver: boolean): T {
  return ver ? c : { ...c, remuneracion: null };
}

export async function listarLegajos(idempresa: number, filtro: FiltroLegajos, verRemuneracion: boolean) {
  const q = filtro.q?.trim();
  const limite = Math.min(filtro.limite ?? 50, 200);
  const pagina = Math.max(filtro.pagina ?? 1, 1);
  const hoy = hoyUtc();
  const where: Prisma.LegajoWhereInput = {
    idempresa,
    deletedAt: null,
    ...(filtro.estado === "egresados" ? { fechaEgreso: { not: null } } : filtro.estado === "todos" ? {} : { fechaEgreso: null }),
    ...(q
      ? {
          OR: [
            { persona: { apellido: { contains: q, mode: "insensitive" } } },
            { persona: { nombre: { contains: q, mode: "insensitive" } } },
            { persona: { nroDocumento: { startsWith: q } } },
            { persona: { cuil: { startsWith: q } } },
            ...(/^\d{1,9}$/.test(q) ? [{ nrolegajo: Number(q) }] : []),
          ],
        }
      : {}),
  };
  const [total, filas] = await Promise.all([
    prisma.legajo.count({ where }),
    prisma.legajo.findMany({
      where,
      orderBy: [{ persona: { apellido: "asc" } }, { persona: { nombre: "asc" } }, { idlegajo: "asc" }],
      skip: (pagina - 1) * limite,
      take: limite,
      include: {
        persona: { select: { apellido: true, nombre: true, nroDocumento: true, cuil: true } },
        condiciones: {
          where: { deletedAt: null, vigenteDesde: { lte: hoy }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: hoy } }] },
          take: 1,
          include: { convenio: { select: { codigo: true, nmconvenio: true } }, categoria: { select: { codigo: true, nmcategoria: true } }, centroCosto: { select: { codigo: true, nmcentrocosto: true } } },
        },
      },
    }),
  ]);
  return {
    total,
    pagina,
    limite,
    items: filas.map((l) => ({
      idlegajo: l.idlegajo,
      nrolegajo: l.nrolegajo,
      persona: l.persona,
      fechaIngreso: l.fechaIngreso,
      fechaEgreso: l.fechaEgreso,
      condicionVigente: l.condiciones[0] ? quitarRemuneracion(l.condiciones[0], verRemuneracion) : null,
    })),
  };
}

// 404 (no 403) si el legajo existe pero es de otra empresa.
async function legajoDeEmpresa(idempresa: number, idlegajo: bigint, tx: Tx | typeof prisma = prisma) {
  const l = await tx.legajo.findFirst({ where: { idlegajo, idempresa, deletedAt: null }, include: { persona: true } });
  if (!l) throw noEncontrado("Legajo");
  return l;
}

export async function obtenerLegajo(idempresa: number, idlegajo: bigint, verRemuneracion: boolean) {
  const l = await prisma.legajo.findFirst({
    where: { idlegajo, idempresa, deletedAt: null },
    include: {
      persona: true,
      motivoEgreso: true,
      condiciones: {
        where: { deletedAt: null },
        orderBy: { vigenteDesde: "desc" },
        include: {
          convenio: { select: { codigo: true, nmconvenio: true } },
          categoria: { select: { codigo: true, nmcategoria: true } },
          puesto: { select: { nmpuesto: true } },
          centroCosto: { select: { codigo: true, nmcentrocosto: true } },
          establecimiento: { select: { codigo: true, nmestablecimiento: true } },
          obraSocial: { select: { nmobrasocial: true } },
          sindicato: { select: { nmsindicato: true } },
        },
      },
      familiares: { where: { deletedAt: null }, orderBy: { idlegajofamiliar: "asc" } },
      cuentasBancarias: { where: { deletedAt: null }, orderBy: { vigenteDesde: "desc" }, include: { banco: { select: { nmbanco: true } } } },
      documentos: { where: { deletedAt: null }, orderBy: { idlegajodocumento: "desc" } },
    },
  });
  if (!l) throw noEncontrado("Legajo");
  const { cuentasBancarias, condiciones, ...resto } = l;
  return {
    ...resto,
    condiciones: condiciones.map((c) => quitarRemuneracion(c, verRemuneracion)),
    // El CBU nunca sale en el detalle: solo enmascarado. Para verlo hay un endpoint aparte, con permiso y auditoría.
    cuentasBancarias: cuentasBancarias.map((c) => ({
      idlegajocuenta: c.idlegajocuenta,
      banco: c.banco?.nmbanco ?? null,
      tipoCuenta: c.tipoCuenta,
      cbuEnmascarado: mascara(c.cbuUltimos4),
      vigenteDesde: c.vigenteDesde,
      vigenteHasta: c.vigenteHasta,
    })),
  };
}

// ---------------------------------------------------------------------------
// Alta, edición y baja
// ---------------------------------------------------------------------------

async function siguienteNumero(tx: Tx, idempresa: number) {
  const max = await tx.legajo.aggregate({ where: { idempresa }, _max: { nrolegajo: true } });
  return (max._max.nrolegajo ?? 0) + 1;
}

export async function crearLegajo(actor: Usuario, idempresa: number, persona: PersonaInput, legajo: LegajoInput, condicion?: CondicionInput) {
  if (condicion && condicion.vigenteDesde < legajo.fechaIngreso) {
    throw new ServiceError("La condición inicial no puede empezar antes del ingreso", 400);
  }
  for (let intento = 0; intento < 3; intento++) {
    try {
      return await prisma.$transaction(async (tx) => {
        // Reingreso: si la persona ya existe en la empresa (mismo CUIL) se reutiliza,
        // siempre que no tenga un legajo vigente.
        const datos = datosPersona(persona);
        let existente = await tx.persona.findFirst({ where: { idempresa, cuil: datos.cuil, deletedAt: null } });
        const reingreso = !!existente;
        if (existente) {
          const vigente = await tx.legajo.findFirst({ where: { idempresa, idpersona: existente.idpersona, deletedAt: null, fechaEgreso: null } });
          if (vigente) throw new ServiceError(`Ya existe un legajo vigente (nº ${vigente.nrolegajo}) para ese CUIL`, 409);
          const ultimo = await tx.legajo.findFirst({ where: { idempresa, idpersona: existente.idpersona, deletedAt: null }, orderBy: { fechaEgreso: "desc" } });
          if (ultimo?.fechaEgreso && legajo.fechaIngreso <= ultimo.fechaEgreso) {
            throw new ServiceError("El nuevo ingreso tiene que ser posterior al egreso del legajo anterior", 400);
          }
        } else {
          existente = await tx.persona.create({ data: { idempresa, ...datos } });
        }
        const nrolegajo = legajo.nrolegajo ?? (await siguienteNumero(tx, idempresa));
        const creado = await tx.legajo.create({
          data: { idempresa, idpersona: existente.idpersona, nrolegajo, fechaIngreso: legajo.fechaIngreso, fechaAntiguedad: legajo.fechaAntiguedad ?? legajo.fechaIngreso, obs: legajo.obs ?? null },
        });
        if (condicion) await insertarCondicion(tx, idempresa, creado.idlegajo, condicion);
        await registrarActividad(tx, actor, "ALTA", "Legajos", creado.idlegajo, {
          idempresa,
          entidadNombre: `Legajo ${nrolegajo}: ${nombreCompleto(existente)}`,
          cambios: [{ campo: "ingreso", anterior: null, nuevo: legajo.fechaIngreso.toISOString().slice(0, 10) }],
        });
        return { idlegajo: creado.idlegajo, nrolegajo, idpersona: existente.idpersona, reingreso };
      });
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "P2002") {
        // Número de legajo repetido: si lo pidieron explícito es un 409; si era automático, otro alta se coló: se reintenta.
        if (legajo.nrolegajo !== undefined) throw new ServiceError(`Ya existe el legajo nº ${legajo.nrolegajo} en esta empresa`, 409);
        continue;
      }
      throw e;
    }
  }
  throw new ServiceError("No se pudo asignar un número de legajo, probá de nuevo", 409);
}

export async function editarPersona(actor: Usuario, idempresa: number, idlegajo: bigint, input: PersonaInput & { fechaAntiguedad?: Date | null; obs?: string | null }) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  const nuevo = datosPersona(input);
  if (nuevo.cuil !== l.persona.cuil) {
    const dup = await prisma.persona.findFirst({ where: { idempresa, cuil: nuevo.cuil, deletedAt: null, idpersona: { not: l.idpersona } } });
    if (dup) throw new ServiceError("Ya existe otra persona con ese CUIL en la empresa", 409);
  }
  const cambios = diffCampos(l.persona as unknown as Record<string, unknown>, nuevo as unknown as Record<string, unknown>, CAMPOS_PERSONA);
  const nuevoLegajo = { fechaAntiguedad: input.fechaAntiguedad ?? l.fechaAntiguedad, obs: input.obs === undefined ? l.obs : input.obs?.trim() || null };
  cambios.push(...diffCampos(l as unknown as Record<string, unknown>, nuevoLegajo, ["fechaAntiguedad", "obs"]));
  if (cambios.length === 0) return { idlegajo, cambios: false };
  await prisma.$transaction(async (tx) => {
    await tx.persona.update({ where: { idpersona: l.idpersona }, data: nuevo });
    await tx.legajo.update({ where: { idlegajo }, data: nuevoLegajo });
    await registrarActividad(tx, actor, "MODIFICACION", "Legajos", idlegajo, { idempresa, entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(nuevo)}`, cambios });
  });
  return { idlegajo, cambios: true };
}

export async function agregarCondicion(actor: Usuario, idempresa: number, idlegajo: bigint, c: CondicionInput) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  return prisma.$transaction(async (tx) => {
    const antes = await tx.legajoCondicion.findFirst({ where: { idlegajo, deletedAt: null }, orderBy: { vigenteDesde: "desc" } });
    const nueva = await insertarCondicion(tx, idempresa, idlegajo, c, l.fechaEgreso);
    // La remuneración no va al diff de auditoría en claro tal cual: sí se registra que cambió, no el monto.
    const resumen = (x: typeof antes) => (x ? { convenio: x.idconvenio, categoria: x.idcategoria, centroCosto: x.idcentrocosto, jornada: x.jornada, remuneracion: x.remuneracion ? "definida" : "escala" } : null);
    await registrarActividad(tx, actor, "MODIFICACION", "Legajos", idlegajo, {
      idempresa,
      entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(l.persona)}`,
      cambios: [{ campo: "condicion", anterior: resumen(antes), nuevo: { ...resumen(nueva), desde: c.vigenteDesde.toISOString().slice(0, 10) } }],
    });
    return { idlegajocondicion: nueva.idlegajocondicion };
  });
}

export async function egresarLegajo(actor: Usuario, idempresa: number, idlegajo: bigint, input: { fechaEgreso: Date; idmotivoegreso: number; obsEgreso?: string | null }) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  if (l.fechaEgreso) throw new ServiceError("El legajo ya tiene egreso. Un reingreso se da de alta como legajo nuevo", 409);
  if (input.fechaEgreso < l.fechaIngreso) throw new ServiceError("El egreso no puede ser anterior al ingreso", 400);
  const motivo = await prisma.motivoEgreso.findFirst({ where: { idmotivoegreso: input.idmotivoegreso, deletedAt: null } });
  if (!motivo) throw new ServiceError("Motivo de egreso inexistente", 400);

  await prisma.$transaction(async (tx) => {
    const posteriores = await tx.legajoCondicion.count({ where: { idlegajo, deletedAt: null, vigenteDesde: { gt: input.fechaEgreso } } });
    if (posteriores > 0) throw new ServiceError("Hay condiciones que empiezan después de esa fecha de egreso", 409);
    // La condición que sigue abierta (o que vence después) termina el día del egreso.
    await tx.legajoCondicion.updateMany({
      where: { idlegajo, deletedAt: null, OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: input.fechaEgreso } }] },
      data: { vigenteHasta: input.fechaEgreso },
    });
    await tx.legajoCuentaBancaria.updateMany({
      where: { idlegajo, deletedAt: null, OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: input.fechaEgreso } }] },
      data: { vigenteHasta: input.fechaEgreso },
    });
    await tx.legajo.update({ where: { idlegajo }, data: { fechaEgreso: input.fechaEgreso, idmotivoegreso: input.idmotivoegreso, obsEgreso: input.obsEgreso?.trim() || null } });
    await registrarActividad(tx, actor, "MODIFICACION", "Legajos", idlegajo, {
      idempresa,
      entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(l.persona)}`,
      cambios: [{ campo: "egreso", anterior: null, nuevo: { fecha: input.fechaEgreso.toISOString().slice(0, 10), motivo: motivo.codigo } }],
    });
  });
}

// Baja lógica: solo si el legajo no tiene historia de liquidación o novedades. Lo
// que ya se liquidó se conserva: para eso está el egreso.
export async function eliminarLegajo(actor: Usuario, idempresa: number, idlegajo: bigint) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  const [novedades, liquidados] = await Promise.all([
    prisma.novedad.count({ where: { idlegajo, deletedAt: null } }),
    prisma.liquidacionLegajo.count({ where: { idlegajo } }),
  ]);
  if (liquidados > 0 || novedades > 0) throw new ServiceError("El legajo tiene novedades o liquidaciones: en lugar de borrarlo, registrá su egreso", 409);
  await prisma.$transaction(async (tx) => {
    const ahora = new Date();
    await tx.legajo.update({ where: { idlegajo }, data: { deletedAt: ahora } });
    await tx.legajoCondicion.updateMany({ where: { idlegajo, deletedAt: null }, data: { deletedAt: ahora } });
    await tx.legajoFamiliar.updateMany({ where: { idlegajo, deletedAt: null }, data: { deletedAt: ahora } });
    await tx.legajoCuentaBancaria.updateMany({ where: { idlegajo, deletedAt: null }, data: { deletedAt: ahora } });
    // La persona se libera (para poder volver a darla de alta) si no tiene otros legajos.
    const otros = await tx.legajo.count({ where: { idempresa, idpersona: l.idpersona, deletedAt: null } });
    if (otros === 0) await tx.persona.update({ where: { idpersona: l.idpersona }, data: { deletedAt: ahora } });
    await registrarActividad(tx, actor, "BAJA", "Legajos", idlegajo, { idempresa, entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(l.persona)}` });
  });
}

// ---------------------------------------------------------------------------
// Familiares (módulo LEGAJOS)
// ---------------------------------------------------------------------------

export interface FamiliarInput {
  parentesco: Prisma.LegajoFamiliarUncheckedCreateInput["parentesco"];
  apellido: string;
  nombre: string;
  nroDocumento?: string | null;
  cuil?: string | null;
  fechaNacimiento?: Date | null;
  discapacidad?: boolean;
  aCargo?: boolean;
  aCargoDesde?: Date | null;
  aCargoHasta?: Date | null;
}

export async function guardarFamiliar(actor: Usuario, idempresa: number, idlegajo: bigint, input: FamiliarInput, idfamiliar?: bigint) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  if (input.aCargoDesde && input.aCargoHasta && input.aCargoHasta < input.aCargoDesde) throw new ServiceError("'a cargo hasta' no puede ser anterior a 'desde'", 400);
  if (idfamiliar !== undefined && !(await prisma.legajoFamiliar.findFirst({ where: { idlegajofamiliar: idfamiliar, idlegajo, deletedAt: null } }))) throw noEncontrado("Familiar");
  const datos = {
    parentesco: input.parentesco,
    apellido: input.apellido.trim(),
    nombre: input.nombre.trim(),
    nroDocumento: input.nroDocumento?.trim() || null,
    cuil: input.cuil || null,
    fechaNacimiento: input.fechaNacimiento ?? null,
    discapacidad: input.discapacidad ?? false,
    aCargo: input.aCargo ?? false,
    aCargoDesde: input.aCargoDesde ?? null,
    aCargoHasta: input.aCargoHasta ?? null,
  };
  return prisma.$transaction(async (tx) => {
    const f = idfamiliar === undefined ? await tx.legajoFamiliar.create({ data: { idlegajo, ...datos } }) : await tx.legajoFamiliar.update({ where: { idlegajofamiliar: idfamiliar }, data: datos });
    await registrarActividad(tx, actor, idfamiliar === undefined ? "ALTA" : "MODIFICACION", "Legajos", idlegajo, {
      idempresa,
      entidadNombre: `Legajo ${l.nrolegajo}: familiar ${datos.apellido}, ${datos.nombre}`,
      cambios: [{ campo: "familiar", anterior: null, nuevo: { parentesco: datos.parentesco, aCargo: datos.aCargo } }],
    });
    return { idlegajofamiliar: f.idlegajofamiliar };
  });
}

export async function eliminarFamiliar(actor: Usuario, idempresa: number, idlegajo: bigint, idfamiliar: bigint) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  const f = await prisma.legajoFamiliar.findFirst({ where: { idlegajofamiliar: idfamiliar, idlegajo, deletedAt: null } });
  if (!f) throw noEncontrado("Familiar");
  await prisma.$transaction(async (tx) => {
    await tx.legajoFamiliar.update({ where: { idlegajofamiliar: idfamiliar }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Legajos", idlegajo, { idempresa, entidadNombre: `Legajo ${l.nrolegajo}: familiar ${f.apellido}, ${f.nombre}` });
  });
}

// ---------------------------------------------------------------------------
// Cuentas bancarias: CBU y alias cifrados; nunca se loguean en claro
// ---------------------------------------------------------------------------

export interface CuentaInput {
  cbu: string;
  alias?: string | null;
  tipoCuenta?: Prisma.LegajoCuentaBancariaUncheckedCreateInput["tipoCuenta"];
  vigenteDesde: Date;
}

export async function agregarCuenta(actor: Usuario, idempresa: number, idlegajo: bigint, input: CuentaInput) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  if (!cbuValido(input.cbu)) throw new ServiceError("CBU inválido (22 dígitos con dígitos verificadores correctos)", 400);
  const banco = await prisma.banco.findFirst({ where: { codigo: bancoDeCbu(input.cbu), deletedAt: null } });
  const cbuC = cifrar(input.cbu);
  const aliasC = input.alias?.trim() ? cifrar(input.alias.trim(), cbuC.claveId) : null;

  return prisma.$transaction(async (tx) => {
    const ultima = await tx.legajoCuentaBancaria.findFirst({ where: { idlegajo, deletedAt: null }, orderBy: { vigenteDesde: "desc" } });
    if (ultima) {
      if (ultima.vigenteDesde >= input.vigenteDesde) throw new ServiceError("Ya hay una cuenta que empieza en esa fecha o después", 409);
      if (ultima.vigenteHasta === null || ultima.vigenteHasta >= input.vigenteDesde) {
        await tx.legajoCuentaBancaria.update({ where: { idlegajocuenta: ultima.idlegajocuenta }, data: { vigenteHasta: sumarDias(input.vigenteDesde, -1) } });
      }
    }
    const c = await tx.legajoCuentaBancaria.create({
      data: {
        idlegajo,
        idbanco: banco?.idbanco ?? null,
        tipoCuenta: input.tipoCuenta ?? "CUENTA_SUELDO",
        cbuCifrado: cbuC.valor,
        aliasCifrado: aliasC?.valor ?? null,
        cbuUltimos4: input.cbu.slice(-4),
        claveId: cbuC.claveId,
        vigenteDesde: input.vigenteDesde,
      },
    });
    // En la auditoría solo van los últimos 4 dígitos, nunca el CBU.
    await registrarActividad(tx, actor, ultima ? "MODIFICACION" : "ALTA", "DatosBancarios", idlegajo, {
      idempresa,
      entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(l.persona)}`,
      cambios: [{ campo: "cuenta", anterior: ultima ? mascara(ultima.cbuUltimos4) : null, nuevo: mascara(c.cbuUltimos4) }],
    });
    return { idlegajocuenta: c.idlegajocuenta, cbuEnmascarado: mascara(c.cbuUltimos4) };
  });
}

// Único camino que entrega el CBU en claro: exige permiso (lo verifica la ruta) y
// deja registro de la consulta ANTES de devolverlo.
export async function verCbu(actor: Usuario, idempresa: number, idlegajo: bigint, idcuenta: bigint, ip?: string | null) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  const c = await prisma.legajoCuentaBancaria.findFirst({ where: { idlegajocuenta: idcuenta, idlegajo, deletedAt: null } });
  if (!c) throw noEncontrado("Cuenta");
  await registrarConsultaSensible(actor, "DatosBancarios", idlegajo, {
    idempresa,
    entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(l.persona)}`,
    que: "ver_cbu",
    ip,
  });
  return { cbu: descifrar(c.cbuCifrado, c.claveId), alias: c.aliasCifrado ? descifrar(c.aliasCifrado, c.claveId) : null };
}

export async function eliminarCuenta(actor: Usuario, idempresa: number, idlegajo: bigint, idcuenta: bigint) {
  const l = await legajoDeEmpresa(idempresa, idlegajo);
  const c = await prisma.legajoCuentaBancaria.findFirst({ where: { idlegajocuenta: idcuenta, idlegajo, deletedAt: null } });
  if (!c) throw noEncontrado("Cuenta");
  await prisma.$transaction(async (tx) => {
    await tx.legajoCuentaBancaria.update({ where: { idlegajocuenta: idcuenta }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "DatosBancarios", idlegajo, {
      idempresa,
      entidadNombre: `Legajo ${l.nrolegajo}: ${nombreCompleto(l.persona)}`,
      cambios: [{ campo: "cuenta", anterior: mascara(c.cbuUltimos4), nuevo: null }],
    });
  });
}
