import type { AlcanceConcepto, ModoRedondeo, Prisma, TipoConcepto, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { puedeEditarCatalogo } from "./equipo.service";
import { dia, enTransaccion, planificarTramo, sinDemo, validarRango, type Vista } from "./vigencias";
import type { ParametroConceptoInput } from "./convenios.service";
import { conceptosUsados, validarFormulas, type Expresiones } from "../validators/formulas";
import { clasificarVariable, BASES_CATALOGO, FUNCIONES, VARIABLES_ENTRADA } from "../motor/variables";
import { noEncontrado, ServiceError } from "../utils/errores";

// Conceptos, sus versiones (fórmula, condición, bases, dependencias, redondeo) y las
// sobrescrituras por empresa.
//
// Quién escribe: los conceptos SISTEMA y CONVENIO son GLOBALES (los comparten todas las
// empresas) y los escribe solo el superadmin. Cada empresa escribe sus conceptos de
// alcance EMPRESA y sus sobrescrituras; los de otra empresa responden 404.

const hoy = () => new Date(new Date().toISOString().slice(0, 10));
const vigenteA = (fecha: Date) => ({ deletedAt: null, vigenteDesde: { lte: fecha }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }] });
const vivoOFuturo = () => ({ deletedAt: null, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: hoy() } }] });

const incluirVersion = {
  bases: { include: { base: { select: { codigo: true } } } },
  dependencias: { include: { depende: { select: { codigo: true, nmconcepto: true } } } },
} satisfies Prisma.ConceptoVersionInclude;

type VersionFila = Prisma.ConceptoVersionGetPayload<{ include: typeof incluirVersion }>;

function serializarVersion({ bases, dependencias, ...v }: VersionFila) {
  return {
    ...v,
    bases: bases.map((b) => ({ base: b.base.codigo, signo: b.signo })).sort((a, b) => a.base.localeCompare(b.base)),
    dependencias: dependencias.map((d) => ({ idconcepto: d.idconceptodepende, codigo: d.depende.codigo, nmconcepto: d.depende.nmconcepto })).sort((a, b) => a.codigo.localeCompare(b.codigo)),
  };
}

const conParametros = { parametros: { orderBy: { clave: "asc" as const } } };

// ---------------------------------------------------------------------------
// Visibilidad y códigos
// ---------------------------------------------------------------------------

/** Lo que una empresa puede ver: sistema, convenios y lo propio. */
function visibles(vista: Vista): Prisma.ConceptoWhereInput {
  return {
    deletedAt: null,
    AND: [
      { OR: [{ alcance: "SISTEMA" }, { alcance: "CONVENIO", convenio: { deletedAt: null } }, { alcance: "EMPRESA", idempresa: vista.idempresa }] },
      vista.incluirDemo ? {} : { OR: [{ esDemo: false }, { alcance: "EMPRESA", idempresa: vista.idempresa }] },
    ],
  };
}

interface Alcance {
  alcance: AlcanceConcepto;
  idconvenio?: number | null;
  idempresa?: number | null;
}

/** Conceptos que una fórmula de ese alcance puede nombrar con c<codigo> o declarar como dependencia. */
function alcanzables(a: Alcance): Prisma.ConceptoWhereInput {
  const deConvenio: Prisma.ConceptoWhereInput = { alcance: "CONVENIO", convenio: { deletedAt: null }, ...(a.alcance === "CONVENIO" ? { idconvenio: a.idconvenio! } : {}) };
  return {
    deletedAt: null,
    OR: [{ alcance: "SISTEMA" }, deConvenio, ...(a.alcance === "EMPRESA" ? [{ alcance: "EMPRESA" as const, idempresa: a.idempresa! }] : [])],
  };
}

async function codigosAlcanzables(a: Alcance): Promise<Set<string>> {
  const filas = await prisma.concepto.findMany({ where: alcanzables(a), select: { codigo: true } });
  return new Set(filas.map((f) => f.codigo));
}

/** Dos conceptos con el mismo código en las reglas de un legajo hacen fallar su liquidación. */
async function exigirCodigoLibre(codigo: string, a: Alcance) {
  let choque: Prisma.ConceptoWhereInput[];
  if (a.alcance === "SISTEMA") choque = [{ alcance: "SISTEMA" }, { alcance: "CONVENIO", convenio: { deletedAt: null } }];
  else if (a.alcance === "CONVENIO") choque = [{ alcance: "SISTEMA" }, { alcance: "CONVENIO", idconvenio: a.idconvenio! }];
  else {
    const usados = await prisma.legajoCondicion.findMany({ where: { idempresa: a.idempresa!, idconvenio: { not: null }, ...vivoOFuturo() }, select: { idconvenio: true }, distinct: ["idconvenio"] });
    choque = [{ alcance: "SISTEMA" }, { alcance: "EMPRESA", idempresa: a.idempresa! }, { alcance: "CONVENIO", idconvenio: { in: usados.map((u) => u.idconvenio!) } }];
  }
  const otro = await prisma.concepto.findFirst({ where: { codigo, deletedAt: null, OR: choque }, select: { alcance: true, nmconcepto: true } });
  if (otro) throw new ServiceError(`El código ${codigo} ya lo usa "${otro.nmconcepto}" (alcance ${otro.alcance})`, 409);
}

// ---------------------------------------------------------------------------
// Fórmulas
// ---------------------------------------------------------------------------

async function advertenciasDe(variables: string[], parametrosCargados?: string[]) {
  const avisos: string[] = [];
  const legales = variables.filter((v) => v.startsWith("legal.")).map((v) => v.slice(6));
  if (legales.length) {
    const hay = new Set((await prisma.parametroLegal.findMany({ where: { clave: { in: legales }, deletedAt: null }, select: { clave: true } })).map((p) => p.clave));
    for (const l of legales) if (!hay.has(l)) avisos.push(`Todavía no hay ningún parámetro legal "${l}": la liquidación va a fallar hasta cargarlo`);
  }
  for (const v of variables) {
    const cl = clasificarVariable(v);
    if (cl?.tipo !== "param" || parametrosCargados?.includes(cl.clave)) continue;
    avisos.push(`"${v}" se carga como parámetro en el concepto del convenio o en la sobrescritura de la empresa`);
  }
  return avisos;
}

async function exigirFormulasValidas(exps: Expresiones, a: Alcance, codigoPropio: string, tieneCantidad = false) {
  const r = validarFormulas(exps, { codigoPropio, tieneCantidad, codigosVisibles: await codigosAlcanzables(a) });
  if (r.errores.length) throw new ServiceError(r.errores.map((e) => `${e.campo}: ${e.mensaje}`).join(" | "), 400);
  return r.variables;
}

// Para el editor de fórmulas: valida sin guardar.
export async function probarFormulas(vista: Vista, exps: Expresiones, a: Alcance, codigoPropio?: string) {
  const alcance = a.alcance === "EMPRESA" ? { ...a, idempresa: vista.idempresa } : a;
  const r = validarFormulas(exps, { codigoPropio, codigosVisibles: await codigosAlcanzables(alcance) });
  return { valida: r.errores.length === 0, errores: r.errores, variables: r.variables, advertencias: await advertenciasDe(r.variables) };
}

export async function ayudaFormulas(vista: Vista) {
  const bases = await prisma.baseImponible.findMany({ where: { deletedAt: null, codigo: { in: [...BASES_CATALOGO] } }, orderBy: { orden: "asc" }, select: { idbase: true, codigo: true, nmbase: true } });
  const codigos = await prisma.concepto.findMany({ where: visibles(vista), select: { idconcepto: true, codigo: true, nmconcepto: true, alcance: true, idconvenio: true }, orderBy: { codigo: "asc" } });
  return {
    funciones: Object.entries(FUNCIONES).map(([nombre, a]) => ({ nombre, ...a })),
    variables: Object.entries(VARIABLES_ENTRADA).map(([nombre, v]) => ({ nombre, ...v })),
    prefijos: ["c<codigo>", "param.<clave>", "legal.<clave>", "escala.basico", "escala.<clave>", "basico_escala", "base.<CODIGO>", "cantidad"],
    operadores: ["+", "-", "*", "/", "==", "!=", "<", "<=", ">", ">=", "y", "o", "no"],
    bases,
    conceptos: codigos,
  };
}

// ---------------------------------------------------------------------------
// Conceptos
// ---------------------------------------------------------------------------

export async function listarConceptos(vista: Vista, f: { alcance?: AlcanceConcepto; idconvenio?: number; q?: string; fecha?: Date }) {
  const fecha = f.fecha ?? hoy();
  const filas = await prisma.concepto.findMany({
    where: {
      AND: [
        visibles(vista),
        f.alcance ? { alcance: f.alcance } : {},
        f.idconvenio ? { OR: [{ idconvenio: f.idconvenio }, { convenioConceptos: { some: { idconvenio: f.idconvenio, ...vigenteA(fecha) } } }] } : {},
        f.q ? { OR: [{ codigo: { startsWith: f.q } }, { nmconcepto: { contains: f.q, mode: "insensitive" } }] } : {},
      ],
    },
    include: {
      versiones: { where: vigenteA(fecha), include: incluirVersion },
      empresaConceptos: { where: { idempresa: vista.idempresa, ...vigenteA(fecha) }, include: conParametros },
    },
    orderBy: [{ codigo: "asc" }, { idconcepto: "asc" }],
    take: 1000,
  });
  return filas.map(({ versiones, empresaConceptos, ...c }) => ({
    ...c,
    versionVigente: versiones[0] ? serializarVersion(versiones[0]) : null,
    sobrescrituraVigente: empresaConceptos[0] ?? null,
  }));
}

async function conceptoVisible(vista: Vista, idconcepto: bigint) {
  const c = await prisma.concepto.findFirst({ where: { AND: [{ idconcepto }, visibles(vista)] } });
  if (!c) throw noEncontrado("Concepto");
  return c;
}

// Lo propio de la empresa se escribe con el permiso de la empresa: catalogo.editar solo abre lo global.
function exigirPermisoDeEmpresa(vista: Vista) {
  if (vista.soloCatalogo) throw new ServiceError("No tenés permiso para esta acción", 403);
}

/** Visible y además escribible por este actor. */
async function conceptoEditable(actor: Usuario, vista: Vista, idconcepto: bigint) {
  const c = await conceptoVisible(vista, idconcepto);
  if (c.alcance !== "EMPRESA") {
    if (!(await puedeEditarCatalogo(actor))) {
      throw new ServiceError("Los conceptos de sistema y de convenio son compartidos: solo los edita el equipo de Vetria con permiso de catálogo. Para tu empresa, usá una sobrescritura", 403);
    }
  } else exigirPermisoDeEmpresa(vista);
  return c;
}

const auditoriaDe = (c: { alcance: AlcanceConcepto; idempresa: number | null }) => ({ idempresa: c.alcance === "EMPRESA" ? c.idempresa : null });

export async function obtenerConcepto(vista: Vista, idconcepto: bigint) {
  await conceptoVisible(vista, idconcepto);
  const { versiones, empresaConceptos, convenioConceptos, ...c } = await prisma.concepto.findUniqueOrThrow({
    where: { idconcepto },
    include: {
      versiones: { where: { deletedAt: null }, include: incluirVersion, orderBy: { vigenteDesde: "desc" } },
      empresaConceptos: { where: { idempresa: vista.idempresa, deletedAt: null }, include: conParametros, orderBy: { vigenteDesde: "desc" } },
      convenioConceptos: {
        where: { deletedAt: null, convenio: { deletedAt: null, ...sinDemo(vista) } },
        include: { ...conParametros, convenio: { select: { idconvenio: true, codigo: true, nmconvenio: true } } },
        orderBy: [{ idconvenio: "asc" }, { vigenteDesde: "desc" }],
      },
    },
  });
  return { ...c, versiones: versiones.map(serializarVersion), sobrescrituras: empresaConceptos, convenios: convenioConceptos };
}

export interface VersionInput {
  descripcion: string;
  tipo: TipoConcepto;
  formula: string;
  formulaCantidad?: string | null;
  condicion?: string | null;
  ordenCalculo?: number;
  imprimeRecibo?: boolean;
  modoRedondeo?: ModoRedondeo;
  decimalesRedondeo?: number;
  observaciones?: string | null;
  bases: { base: string; signo: 1 | -1 }[];
  dependencias: bigint[];
  vigenteHasta?: Date | null;
}

export interface ConceptoInput {
  alcance: AlcanceConcepto;
  idconvenio?: number | null;
  codigo: string;
  nmconcepto: string;
  activo?: boolean;
  esDemo?: boolean;
  version?: VersionInput & { vigenteDesde: Date };
}

// Valida lo que depende del alcance del concepto y arma las filas hijas.
async function prepararVersion(concepto: Alcance & { codigo: string; idconcepto?: bigint }, v: VersionInput) {
  const variables = await exigirFormulasValidas(v, concepto, concepto.codigo);

  const codigosBase = v.bases.map((b) => b.base);
  if (new Set(codigosBase).size !== codigosBase.length) throw new ServiceError("Hay bases repetidas", 400);
  const bases = await prisma.baseImponible.findMany({ where: { codigo: { in: codigosBase }, deletedAt: null } });
  const idBase = new Map(bases.map((b) => [b.codigo, b.idbase]));
  const faltaBase = codigosBase.find((c) => !idBase.has(c));
  if (faltaBase) throw new ServiceError(`La base "${faltaBase}" no existe`, 400);

  const dependencias = [...new Set(v.dependencias.map(String))].map((x) => BigInt(x));
  if (concepto.idconcepto !== undefined && dependencias.includes(concepto.idconcepto)) throw new ServiceError("Un concepto no puede depender de sí mismo", 400);
  if (dependencias.length) {
    const hay = await prisma.concepto.count({ where: { AND: [{ idconcepto: { in: dependencias } }, alcanzables(concepto)] } });
    if (hay !== dependencias.length) throw new ServiceError("Alguna dependencia no existe o no está disponible desde este alcance", 400);
  }

  return {
    variables,
    campos: {
      descripcion: v.descripcion,
      tipo: v.tipo,
      formula: v.formula,
      formulaCantidad: v.formulaCantidad || null,
      condicion: v.condicion || null,
      ordenCalculo: v.ordenCalculo ?? 0,
      imprimeRecibo: v.imprimeRecibo ?? v.tipo !== "CONTRIBUCION",
      modoRedondeo: v.modoRedondeo ?? ("MATEMATICO" as const),
      decimalesRedondeo: v.decimalesRedondeo ?? 2,
      observaciones: v.observaciones || null,
    },
    bases: v.bases.map((b) => ({ idbase: idBase.get(b.base)!, signo: b.signo })),
    dependencias: dependencias.map((idconceptodepende) => ({ idconceptodepende })),
  };
}

export async function crearConcepto(actor: Usuario, vista: Vista, input: ConceptoInput) {
  const { alcance } = input;
  if (alcance !== "EMPRESA") {
    if (!(await puedeEditarCatalogo(actor))) throw new ServiceError("Solo el equipo de Vetria con permiso de catálogo puede crear conceptos de sistema o de convenio", 403);
  } else exigirPermisoDeEmpresa(vista);
  if (alcance === "CONVENIO") {
    if (!input.idconvenio) throw new ServiceError("Un concepto de convenio necesita 'idconvenio'", 400);
    if (!(await prisma.convenio.findFirst({ where: { idconvenio: input.idconvenio, deletedAt: null } }))) throw noEncontrado("Convenio");
  } else if (input.idconvenio) {
    throw new ServiceError("'idconvenio' solo va en conceptos de alcance CONVENIO", 400);
  }

  const empresa = alcance === "EMPRESA" ? await prisma.empresa.findUniqueOrThrow({ where: { idempresa: vista.idempresa } }) : null;
  const dueno = { alcance, idconvenio: alcance === "CONVENIO" ? input.idconvenio! : null, idempresa: empresa?.idempresa ?? null };
  await exigirCodigoLibre(input.codigo, dueno);
  const version = input.version ? await prepararVersion({ ...dueno, codigo: input.codigo }, input.version) : null;

  const creado = await enTransaccion("Ya existe un concepto con ese código", async (tx) => {
    const c = await tx.concepto.create({
      data: {
        ...dueno,
        codigo: input.codigo,
        nmconcepto: input.nmconcepto,
        activo: input.activo ?? true,
        esDemo: empresa ? empresa.esDemo : (input.esDemo ?? false),
      },
    });
    if (version) {
      await tx.conceptoVersion.create({
        data: {
          idconcepto: c.idconcepto,
          vigenteDesde: input.version!.vigenteDesde,
          vigenteHasta: input.version!.vigenteHasta ?? null,
          ...version.campos,
          bases: { create: version.bases },
          dependencias: { create: version.dependencias },
        },
      });
    }
    await registrarActividad(tx, actor, "ALTA", "Conceptos", c.idconcepto, {
      ...auditoriaDe(c),
      entidadNombre: `${c.codigo} ${c.nmconcepto}`,
      cambios: { alcance, ...(version ? { formula: version.campos.formula, desde: dia(input.version!.vigenteDesde) } : {}) },
    });
    return c;
  });
  return { ...(await obtenerConcepto(vista, creado.idconcepto)), advertencias: version ? await advertenciasDe(version.variables) : [] };
}

export async function editarConcepto(actor: Usuario, vista: Vista, idconcepto: bigint, input: { nmconcepto: string; activo?: boolean }) {
  const previo = await conceptoEditable(actor, vista, idconcepto);
  return enTransaccion("Ya existe un concepto con ese código", async (tx) => {
    const c = await tx.concepto.update({ where: { idconcepto }, data: input });
    await registrarActividad(tx, actor, "MODIFICACION", "Conceptos", idconcepto, {
      ...auditoriaDe(c),
      entidadNombre: `${c.codigo} ${c.nmconcepto}`,
      cambios: diffCampos(previo, c, ["nmconcepto", "activo"]),
    });
    return c;
  });
}

export async function eliminarConcepto(actor: Usuario, vista: Vista, idconcepto: bigint) {
  const c = await conceptoEditable(actor, vista, idconcepto);

  const enConvenios = await prisma.convenioConcepto.count({ where: { idconcepto, convenio: { deletedAt: null }, ...vivoOFuturo() } });
  if (enConvenios > 0) throw new ServiceError(`El concepto está vigente en ${enConvenios} convenio(s): quitalo de ahí antes`, 409);

  // Si otra fórmula vigente usa c<codigo>, borrarlo haría fallar esas liquidaciones.
  const usan: Prisma.ConceptoWhereInput =
    c.alcance === "SISTEMA"
      ? {}
      : c.alcance === "CONVENIO"
        ? { OR: [{ alcance: "SISTEMA" }, { idconvenio: c.idconvenio }] }
        : { idempresa: c.idempresa };
  const [versiones, sobrescrituras] = await Promise.all([
    prisma.conceptoVersion.findMany({
      where: { idconcepto: { not: idconcepto }, concepto: { deletedAt: null, ...usan }, ...vivoOFuturo() },
      select: { formula: true, formulaCantidad: true, condicion: true, concepto: { select: { codigo: true } } },
    }),
    prisma.empresaConcepto.findMany({
      where: { idconcepto: { not: idconcepto }, formula: { not: null }, concepto: { deletedAt: null }, ...(c.alcance === "EMPRESA" ? { idempresa: c.idempresa! } : {}), ...vivoOFuturo() },
      select: { formula: true, concepto: { select: { codigo: true } } },
    }),
  ]);
  const referentes = [
    ...versiones.filter((v) => conceptosUsados(v.formula, v.formulaCantidad, v.condicion).has(c.codigo)),
    ...sobrescrituras.filter((s) => conceptosUsados(s.formula).has(c.codigo)),
  ].map((x) => x.concepto.codigo);
  if (referentes.length) throw new ServiceError(`Las fórmulas de los conceptos ${[...new Set(referentes)].sort().join(", ")} usan c${c.codigo}: cambialas antes`, 409);

  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.concepto.update({ where: { idconcepto }, data: { deletedAt: new Date(), activo: false } });
    await registrarActividad(tx, actor, "BAJA", "Conceptos", idconcepto, { ...auditoriaDe(c), entidadNombre: `${c.codigo} ${c.nmconcepto}` });
  });
}

// ---------------------------------------------------------------------------
// Versiones
// ---------------------------------------------------------------------------

export async function crearVersion(actor: Usuario, vista: Vista, idconcepto: bigint, input: VersionInput & { vigenteDesde: Date }) {
  const c = await conceptoEditable(actor, vista, idconcepto);
  const v = await prepararVersion(c, input);
  const fila = await enTransaccion("Ya existe esa versión", async (tx) => {
    const existentes = await tx.conceptoVersion.findMany({ where: { idconcepto, deletedAt: null } });
    const { cerrar } = planificarTramo(existentes.map((x) => ({ id: x.idconceptoversion, vigenteDesde: x.vigenteDesde, vigenteHasta: x.vigenteHasta })), input);
    if (cerrar) await tx.conceptoVersion.update({ where: { idconceptoversion: cerrar.id }, data: { vigenteHasta: cerrar.vigenteHasta } });
    const nueva = await tx.conceptoVersion.create({
      data: {
        idconcepto,
        vigenteDesde: input.vigenteDesde,
        vigenteHasta: input.vigenteHasta ?? null,
        ...v.campos,
        bases: { create: v.bases },
        dependencias: { create: v.dependencias },
      },
      include: incluirVersion,
    });
    await registrarActividad(tx, actor, "ALTA", "Conceptos", nueva.idconceptoversion, {
      ...auditoriaDe(c),
      entidadNombre: `Versión de ${c.codigo} desde ${dia(nueva.vigenteDesde)}`,
      cambios: { formula: nueva.formula, ...(cerrar ? { tramoCerrado: String(cerrar.id), cerradoHasta: dia(cerrar.vigenteHasta) } : {}) },
    });
    return nueva;
  });
  return { ...serializarVersion(fila), advertencias: await advertenciasDe(v.variables) };
}

async function versionViva(idconcepto: bigint, idconceptoversion: bigint) {
  const v = await prisma.conceptoVersion.findFirst({ where: { idconceptoversion, idconcepto, deletedAt: null }, include: incluirVersion });
  if (!v) throw noEncontrado("Versión");
  return v;
}

const planaVersion = (v: ReturnType<typeof serializarVersion>) => ({
  ...v,
  bases: v.bases.map((b) => `${b.signo < 0 ? "-" : ""}${b.base}`).join(", "),
  dependencias: v.dependencias.map((d) => d.codigo).join(", "),
});

export async function editarVersion(actor: Usuario, vista: Vista, idconcepto: bigint, idv: bigint, input: VersionInput) {
  const c = await conceptoEditable(actor, vista, idconcepto);
  const previa = await versionViva(idconcepto, idv);
  const vigenteHasta = input.vigenteHasta === undefined ? previa.vigenteHasta : input.vigenteHasta;
  validarRango({ vigenteDesde: previa.vigenteDesde, vigenteHasta });
  const v = await prepararVersion(c, input);
  const fila = await enTransaccion("Ya existe esa versión", async (tx) => {
    const nueva = await tx.conceptoVersion.update({
      where: { idconceptoversion: idv },
      data: { ...v.campos, vigenteHasta, bases: { deleteMany: {}, create: v.bases }, dependencias: { deleteMany: {}, create: v.dependencias } },
      include: incluirVersion,
    });
    await registrarActividad(tx, actor, "MODIFICACION", "Conceptos", idv, {
      ...auditoriaDe(c),
      entidadNombre: `Versión de ${c.codigo} desde ${dia(nueva.vigenteDesde)}`,
      cambios: diffCampos(planaVersion(serializarVersion(previa)), planaVersion(serializarVersion(nueva)), [
        "descripcion", "tipo", "formula", "formulaCantidad", "condicion", "ordenCalculo", "imprimeRecibo", "modoRedondeo", "decimalesRedondeo", "observaciones", "vigenteHasta", "bases", "dependencias",
      ]),
    });
    return nueva;
  });
  return { ...serializarVersion(fila), advertencias: await advertenciasDe(v.variables) };
}

export async function eliminarVersion(actor: Usuario, vista: Vista, idconcepto: bigint, idv: bigint) {
  const c = await conceptoEditable(actor, vista, idconcepto);
  const v = await versionViva(idconcepto, idv);
  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.conceptoVersion.update({ where: { idconceptoversion: idv }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Conceptos", idv, { ...auditoriaDe(c), entidadNombre: `Versión de ${c.codigo} desde ${dia(v.vigenteDesde)}` });
  });
}

// ---------------------------------------------------------------------------
// Sobrescrituras de la empresa activa
// ---------------------------------------------------------------------------

export interface SobrescrituraInput {
  vigenteHasta?: Date | null;
  activo?: boolean;
  formula?: string | null;
  descripcion?: string | null;
  parametros: ParametroConceptoInput[];
}

async function validarSobrescritura(vista: Vista, concepto: { idconcepto: bigint; codigo: string }, input: SobrescrituraInput) {
  if (!input.formula) return [];
  const conCantidad = await prisma.conceptoVersion.count({ where: { idconcepto: concepto.idconcepto, formulaCantidad: { not: null }, ...vivoOFuturo() } });
  const variables = await exigirFormulasValidas({ formula: input.formula }, { alcance: "EMPRESA", idempresa: vista.idempresa }, concepto.codigo, conCantidad > 0);
  return advertenciasDe(variables, input.parametros.map((p) => p.clave));
}

export async function crearSobrescritura(actor: Usuario, vista: Vista, idconcepto: bigint, input: SobrescrituraInput & { vigenteDesde: Date }) {
  exigirPermisoDeEmpresa(vista);
  const c = await conceptoVisible(vista, idconcepto);
  const advertencias = await validarSobrescritura(vista, c, input);
  const { idempresa } = vista;
  const fila = await enTransaccion("Hay claves de parámetros repetidas", async (tx) => {
    const existentes = await tx.empresaConcepto.findMany({ where: { idempresa, idconcepto, deletedAt: null } });
    const { cerrar } = planificarTramo(existentes.map((x) => ({ id: x.idempresaconcepto, vigenteDesde: x.vigenteDesde, vigenteHasta: x.vigenteHasta })), input);
    if (cerrar) await tx.empresaConcepto.update({ where: { idempresaconcepto: cerrar.id }, data: { vigenteHasta: cerrar.vigenteHasta } });
    const s = await tx.empresaConcepto.create({
      data: {
        idempresa,
        idconcepto,
        vigenteDesde: input.vigenteDesde,
        vigenteHasta: input.vigenteHasta ?? null,
        activo: input.activo ?? true,
        formula: input.formula || null,
        descripcion: input.descripcion || null,
        parametros: { create: input.parametros },
      },
      include: conParametros,
    });
    await registrarActividad(tx, actor, "ALTA", "Conceptos", s.idempresaconcepto, {
      idempresa,
      entidadNombre: `Sobrescritura de ${c.codigo} desde ${dia(s.vigenteDesde)}`,
      cambios: { activo: s.activo, formula: s.formula, ...(cerrar ? { tramoCerrado: String(cerrar.id), cerradoHasta: dia(cerrar.vigenteHasta) } : {}) },
    });
    return s;
  });
  return { ...fila, advertencias };
}

async function sobrescrituraViva(idempresa: number, idconcepto: bigint, id: bigint) {
  const s = await prisma.empresaConcepto.findFirst({ where: { idempresaconcepto: id, idempresa, idconcepto, deletedAt: null }, include: { ...conParametros, concepto: { select: { codigo: true } } } });
  if (!s) throw noEncontrado("Sobrescritura");
  return s;
}

const textoParametros = (p: { clave: string; valorNumerico: unknown }[]) => [...p].sort((a, b) => a.clave.localeCompare(b.clave)).map((x) => `${x.clave}=${String(x.valorNumerico)}`).join("; ");

export async function editarSobrescritura(actor: Usuario, vista: Vista, idconcepto: bigint, id: bigint, input: SobrescrituraInput) {
  exigirPermisoDeEmpresa(vista);
  const c = await conceptoVisible(vista, idconcepto);
  const previa = await sobrescrituraViva(vista.idempresa, idconcepto, id);
  const vigenteHasta = input.vigenteHasta === undefined ? previa.vigenteHasta : input.vigenteHasta;
  validarRango({ vigenteDesde: previa.vigenteDesde, vigenteHasta });
  const advertencias = await validarSobrescritura(vista, c, input);
  const fila = await enTransaccion("Hay claves de parámetros repetidas", async (tx) => {
    const s = await tx.empresaConcepto.update({
      where: { idempresaconcepto: id },
      data: { vigenteHasta, activo: input.activo ?? previa.activo, formula: input.formula || null, descripcion: input.descripcion || null, parametros: { deleteMany: {}, create: input.parametros } },
      include: conParametros,
    });
    await registrarActividad(tx, actor, "MODIFICACION", "Conceptos", id, {
      idempresa: vista.idempresa,
      entidadNombre: `Sobrescritura de ${c.codigo}`,
      cambios: diffCampos(
        { ...previa, parametros: textoParametros(previa.parametros) },
        { ...s, parametros: textoParametros(s.parametros) },
        ["activo", "formula", "descripcion", "vigenteHasta", "parametros"]
      ),
    });
    return s;
  });
  return { ...fila, advertencias };
}

export async function eliminarSobrescritura(actor: Usuario, vista: Vista, idconcepto: bigint, id: bigint) {
  exigirPermisoDeEmpresa(vista);
  const s = await sobrescrituraViva(vista.idempresa, idconcepto, id);
  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.empresaConcepto.update({ where: { idempresaconcepto: id }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Conceptos", id, { idempresa: vista.idempresa, entidadNombre: `Sobrescritura de ${s.concepto.codigo} desde ${dia(s.vigenteDesde)}` });
  });
}
