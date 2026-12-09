import type { TipoRemuneracion, TipoValorParametro, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { dia, enTransaccion, planificarTramo, sinDemo, validarRango, type Vista } from "./vigencias";
import { noEncontrado, ServiceError } from "../utils/errores";

// Convenios, categorías, escalas y conceptos que aplica cada convenio. Todo es GLOBAL
// (compartido entre empresas): lo escribe solo el superadmin; las empresas lo leen.

const vigenteA = (fecha: Date) => ({ deletedAt: null, vigenteDesde: { lte: fecha }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: fecha } }] });
const hoy = () => new Date(new Date().toISOString().slice(0, 10));

/** Condiciones laborales actuales o futuras que impiden borrar algo del convenio. */
const enUsoHoy = () => ({ deletedAt: null, legajo: { deletedAt: null }, OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: hoy() } }] });

// ---------------------------------------------------------------------------
// Convenios
// ---------------------------------------------------------------------------

export interface ConvenioInput {
  codigo: string;
  nmconvenio: string;
  rubro?: string | null;
  idsindicato?: number | null;
  activo?: boolean;
  esDemo?: boolean;
}

export async function listarConvenios(vista: Vista) {
  const filas = await prisma.convenio.findMany({
    where: { deletedAt: null, ...sinDemo(vista) },
    include: { sindicato: { select: { idsindicato: true, nmsindicato: true } }, _count: { select: { categorias: { where: { deletedAt: null } } } } },
    orderBy: { nmconvenio: "asc" },
  });
  return filas.map(({ _count, ...c }) => ({ ...c, cantidadCategorias: _count.categorias }));
}

async function convenioVisible(vista: Vista, idconvenio: number) {
  const c = await prisma.convenio.findFirst({ where: { idconvenio, deletedAt: null, ...sinDemo(vista) } });
  if (!c) throw noEncontrado("Convenio");
  return c;
}

// Detalle con las categorías y la escala vigente de cada una a la fecha pedida.
export async function obtenerConvenio(vista: Vista, idconvenio: number, fecha = hoy()) {
  await convenioVisible(vista, idconvenio);
  const c = await prisma.convenio.findUniqueOrThrow({
    where: { idconvenio },
    include: {
      sindicato: { select: { idsindicato: true, nmsindicato: true } },
      categorias: {
        where: { deletedAt: null },
        orderBy: [{ orden: "asc" }, { codigo: "asc" }],
        include: { escalas: { where: vigenteA(fecha), include: { valores: { orderBy: { clave: "asc" } } } } },
      },
    },
  });
  return { ...c, categorias: c.categorias.map(({ escalas, ...cat }) => ({ ...cat, escalaVigente: escalas[0] ?? null })) };
}

export async function guardarConvenio(actor: Usuario, input: ConvenioInput, idconvenio?: number) {
  const previo = idconvenio === undefined ? null : await prisma.convenio.findFirst({ where: { idconvenio, deletedAt: null } });
  if (idconvenio !== undefined && !previo) throw noEncontrado("Convenio");
  if (input.idsindicato && !(await prisma.sindicato.findFirst({ where: { idsindicato: input.idsindicato, deletedAt: null } }))) {
    throw new ServiceError("El sindicato no existe", 400);
  }
  const datos = {
    codigo: input.codigo,
    nmconvenio: input.nmconvenio,
    rubro: input.rubro ?? null,
    idsindicato: input.idsindicato ?? null,
    ...(input.activo !== undefined ? { activo: input.activo } : {}),
    ...(input.esDemo !== undefined ? { esDemo: input.esDemo } : {}),
  };
  return enTransaccion("Ya existe un convenio con ese código", async (tx) => {
    const c = previo ? await tx.convenio.update({ where: { idconvenio: previo.idconvenio }, data: datos }) : await tx.convenio.create({ data: datos });
    await registrarActividad(tx, actor, previo ? "MODIFICACION" : "ALTA", "Convenios", c.idconvenio, {
      entidadNombre: `${c.codigo} ${c.nmconvenio}`,
      cambios: previo ? diffCampos(previo, c, ["codigo", "nmconvenio", "rubro", "idsindicato", "activo", "esDemo"]) : undefined,
    });
    return c;
  });
}

export async function eliminarConvenio(actor: Usuario, idconvenio: number) {
  const c = await prisma.convenio.findFirst({ where: { idconvenio, deletedAt: null } });
  if (!c) throw noEncontrado("Convenio");
  const enUso = await prisma.legajoCondicion.count({ where: { idconvenio, ...enUsoHoy() } });
  if (enUso > 0) throw new ServiceError(`El convenio lo usan ${enUso} legajo(s): no se puede dar de baja`, 409);
  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.convenio.update({ where: { idconvenio }, data: { deletedAt: new Date(), activo: false } });
    await registrarActividad(tx, actor, "BAJA", "Convenios", idconvenio, { entidadNombre: `${c.codigo} ${c.nmconvenio}` });
  });
}

// ---------------------------------------------------------------------------
// Categorías
// ---------------------------------------------------------------------------

export interface CategoriaInput {
  codigo: string;
  nmcategoria: string;
  orden?: number;
  activa?: boolean;
}

async function categoriaViva(idconvenio: number, idcategoria: number) {
  const c = await prisma.convenioCategoria.findFirst({ where: { idcategoria, idconvenio, deletedAt: null, convenio: { deletedAt: null } }, include: { convenio: true } });
  if (!c) throw noEncontrado("Categoría");
  return c;
}

export async function guardarCategoria(actor: Usuario, idconvenio: number, input: CategoriaInput, idcategoria?: number) {
  const convenio = await prisma.convenio.findFirst({ where: { idconvenio, deletedAt: null } });
  if (!convenio) throw noEncontrado("Convenio");
  const previa = idcategoria === undefined ? null : await categoriaViva(idconvenio, idcategoria);
  return enTransaccion("Ya existe una categoría con ese código en el convenio", async (tx) => {
    const c = previa
      ? await tx.convenioCategoria.update({ where: { idcategoria: previa.idcategoria }, data: input })
      : await tx.convenioCategoria.create({ data: { ...input, idconvenio } });
    await registrarActividad(tx, actor, previa ? "MODIFICACION" : "ALTA", "Convenios", c.idcategoria, {
      entidadNombre: `Categoría ${c.codigo} de ${convenio.codigo}`,
      cambios: previa ? diffCampos(previa, c, ["codigo", "nmcategoria", "orden", "activa"]) : undefined,
    });
    return c;
  });
}

export async function eliminarCategoria(actor: Usuario, idconvenio: number, idcategoria: number) {
  const c = await categoriaViva(idconvenio, idcategoria);
  const enUso = await prisma.legajoCondicion.count({ where: { idcategoria, ...enUsoHoy() } });
  if (enUso > 0) throw new ServiceError(`La categoría la usan ${enUso} legajo(s): no se puede dar de baja`, 409);
  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.convenioCategoria.update({ where: { idcategoria }, data: { deletedAt: new Date(), activa: false } });
    await registrarActividad(tx, actor, "BAJA", "Convenios", idcategoria, { entidadNombre: `Categoría ${c.codigo} de ${c.convenio.codigo}` });
  });
}

// ---------------------------------------------------------------------------
// Escalas
// ---------------------------------------------------------------------------

export interface ValorEscalaInput {
  clave: string;
  descripcion?: string | null;
  tipoValor: TipoValorParametro;
  valor: string;
}

export interface EscalaInput {
  vigenteDesde: Date;
  vigenteHasta?: Date | null;
  basico: string;
  tipoValor?: TipoRemuneracion;
  origen?: string | null;
  valores: ValorEscalaInput[];
}

export async function listarEscalas(vista: Vista, idconvenio: number, idcategoria: number) {
  await convenioVisible(vista, idconvenio);
  await categoriaViva(idconvenio, idcategoria);
  return prisma.convenioEscala.findMany({
    where: { idcategoria, deletedAt: null },
    include: { valores: { orderBy: { clave: "asc" } } },
    orderBy: { vigenteDesde: "desc" },
  });
}

export async function crearEscala(actor: Usuario, idconvenio: number, idcategoria: number, input: EscalaInput) {
  const cat = await categoriaViva(idconvenio, idcategoria);
  return enTransaccion("Hay claves de valores repetidas", async (tx) => {
    const existentes = await tx.convenioEscala.findMany({ where: { idcategoria, deletedAt: null } });
    const { cerrar } = planificarTramo(existentes.map((e) => ({ id: e.idescala, vigenteDesde: e.vigenteDesde, vigenteHasta: e.vigenteHasta })), input);
    if (cerrar) await tx.convenioEscala.update({ where: { idescala: cerrar.id }, data: { vigenteHasta: cerrar.vigenteHasta } });
    const e = await tx.convenioEscala.create({
      data: {
        idcategoria,
        vigenteDesde: input.vigenteDesde,
        vigenteHasta: input.vigenteHasta ?? null,
        basico: input.basico,
        tipoValor: input.tipoValor ?? "MENSUAL",
        origen: input.origen ?? null,
        esDemo: cat.convenio.esDemo,
        valores: { create: input.valores },
      },
      include: { valores: { orderBy: { clave: "asc" } } },
    });
    await registrarActividad(tx, actor, "ALTA", "Convenios", e.idescala, {
      entidadNombre: `Escala ${cat.convenio.codigo}/${cat.codigo} desde ${dia(e.vigenteDesde)}`,
      cambios: { basico: e.basico.toFixed(), ...(cerrar ? { tramoCerrado: String(cerrar.id), cerradoHasta: dia(cerrar.vigenteHasta) } : {}) },
    });
    return e;
  });
}

async function escalaViva(idcategoria: number, idescala: bigint) {
  const e = await prisma.convenioEscala.findFirst({ where: { idescala, idcategoria, deletedAt: null }, include: { valores: true } });
  if (!e) throw noEncontrado("Escala");
  return e;
}

const textoValores = (v: { clave: string; valor: unknown }[]) => [...v].sort((a, b) => a.clave.localeCompare(b.clave)).map((x) => `${x.clave}=${String(x.valor)}`).join("; ");

export async function editarEscala(actor: Usuario, idconvenio: number, idcategoria: number, idescala: bigint, input: Omit<EscalaInput, "vigenteDesde">) {
  const cat = await categoriaViva(idconvenio, idcategoria);
  const previa = await escalaViva(idcategoria, idescala);
  const vigenteHasta = input.vigenteHasta === undefined ? previa.vigenteHasta : input.vigenteHasta;
  validarRango({ vigenteDesde: previa.vigenteDesde, vigenteHasta });
  return enTransaccion("Hay claves de valores repetidas", async (tx) => {
    const e = await tx.convenioEscala.update({
      where: { idescala },
      data: { vigenteHasta, basico: input.basico, tipoValor: input.tipoValor ?? previa.tipoValor, origen: input.origen ?? null, valores: { deleteMany: {}, create: input.valores } },
      include: { valores: { orderBy: { clave: "asc" } } },
    });
    await registrarActividad(tx, actor, "MODIFICACION", "Convenios", idescala, {
      entidadNombre: `Escala ${cat.convenio.codigo}/${cat.codigo} desde ${dia(e.vigenteDesde)}`,
      cambios: diffCampos(
        { ...previa, valores: textoValores(previa.valores) },
        { ...e, valores: textoValores(e.valores) },
        ["basico", "tipoValor", "origen", "vigenteHasta", "valores"]
      ),
    });
    return e;
  });
}

export async function eliminarEscala(actor: Usuario, idconvenio: number, idcategoria: number, idescala: bigint) {
  const cat = await categoriaViva(idconvenio, idcategoria);
  const e = await escalaViva(idcategoria, idescala);
  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.convenioEscala.update({ where: { idescala }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Convenios", idescala, { entidadNombre: `Escala ${cat.convenio.codigo}/${cat.codigo} desde ${dia(e.vigenteDesde)}` });
  });
}

// ---------------------------------------------------------------------------
// Conceptos que aplica un convenio (con sus parámetros)
// ---------------------------------------------------------------------------

export interface ParametroConceptoInput {
  clave: string;
  tipoValor: TipoValorParametro;
  valorNumerico: string;
}

export interface ConvenioConceptoInput {
  idconcepto: bigint;
  vigenteDesde: Date;
  vigenteHasta?: Date | null;
  parametros: ParametroConceptoInput[];
}

const conParametros = {
  concepto: { select: { idconcepto: true, codigo: true, nmconcepto: true, alcance: true, activo: true } },
  parametros: { orderBy: { clave: "asc" as const } },
};

export async function listarConvenioConceptos(vista: Vista, idconvenio: number, fecha?: Date) {
  await convenioVisible(vista, idconvenio);
  return prisma.convenioConcepto.findMany({
    where: { idconvenio, concepto: { deletedAt: null }, ...(fecha ? vigenteA(fecha) : { deletedAt: null }) },
    include: conParametros,
    orderBy: [{ concepto: { codigo: "asc" } }, { vigenteDesde: "desc" }],
  });
}

export async function agregarConvenioConcepto(actor: Usuario, idconvenio: number, input: ConvenioConceptoInput) {
  const convenio = await prisma.convenio.findFirst({ where: { idconvenio, deletedAt: null } });
  if (!convenio) throw noEncontrado("Convenio");
  // Un convenio solo puede aplicar conceptos de sistema o propios: uno de empresa o de otro convenio no entra nunca.
  const concepto = await prisma.concepto.findFirst({
    where: { idconcepto: input.idconcepto, deletedAt: null, OR: [{ alcance: "SISTEMA" }, { alcance: "CONVENIO", idconvenio }] },
  });
  if (!concepto) throw new ServiceError("El concepto no existe o no se puede aplicar a este convenio (tiene que ser de sistema o del propio convenio)", 400);

  return enTransaccion("Hay claves de parámetros repetidas", async (tx) => {
    const existentes = await tx.convenioConcepto.findMany({ where: { idconvenio, idconcepto: input.idconcepto, deletedAt: null } });
    const { cerrar } = planificarTramo(existentes.map((x) => ({ id: x.idconvenioconcepto, vigenteDesde: x.vigenteDesde, vigenteHasta: x.vigenteHasta })), input);
    if (cerrar) await tx.convenioConcepto.update({ where: { idconvenioconcepto: cerrar.id }, data: { vigenteHasta: cerrar.vigenteHasta } });
    const cc = await tx.convenioConcepto.create({
      data: {
        idconvenio,
        idconcepto: input.idconcepto,
        vigenteDesde: input.vigenteDesde,
        vigenteHasta: input.vigenteHasta ?? null,
        esDemo: convenio.esDemo,
        parametros: { create: input.parametros },
      },
      include: conParametros,
    });
    await registrarActividad(tx, actor, "ALTA", "Convenios", cc.idconvenioconcepto, {
      entidadNombre: `Concepto ${concepto.codigo} en ${convenio.codigo} desde ${dia(cc.vigenteDesde)}`,
      cambios: cerrar ? { tramoCerrado: String(cerrar.id), cerradoHasta: dia(cerrar.vigenteHasta) } : undefined,
    });
    return cc;
  });
}

async function convenioConceptoVivo(idconvenio: number, id: bigint) {
  const x = await prisma.convenioConcepto.findFirst({ where: { idconvenioconcepto: id, idconvenio, deletedAt: null }, include: { ...conParametros, convenio: true } });
  if (!x) throw noEncontrado("Concepto del convenio");
  return x;
}

const textoParametros = (p: { clave: string; valorNumerico: unknown }[]) => [...p].sort((a, b) => a.clave.localeCompare(b.clave)).map((x) => `${x.clave}=${String(x.valorNumerico)}`).join("; ");

export async function editarConvenioConcepto(actor: Usuario, idconvenio: number, id: bigint, input: { vigenteHasta?: Date | null; parametros: ParametroConceptoInput[] }) {
  const previo = await convenioConceptoVivo(idconvenio, id);
  const vigenteHasta = input.vigenteHasta === undefined ? previo.vigenteHasta : input.vigenteHasta;
  validarRango({ vigenteDesde: previo.vigenteDesde, vigenteHasta });
  return enTransaccion("Hay claves de parámetros repetidas", async (tx) => {
    const cc = await tx.convenioConcepto.update({
      where: { idconvenioconcepto: id },
      data: { vigenteHasta, parametros: { deleteMany: {}, create: input.parametros } },
      include: conParametros,
    });
    await registrarActividad(tx, actor, "MODIFICACION", "Convenios", id, {
      entidadNombre: `Concepto ${previo.concepto.codigo} en ${previo.convenio.codigo}`,
      cambios: diffCampos(
        { vigenteHasta: previo.vigenteHasta, parametros: textoParametros(previo.parametros) },
        { vigenteHasta: cc.vigenteHasta, parametros: textoParametros(cc.parametros) },
        ["vigenteHasta", "parametros"]
      ),
    });
    return cc;
  });
}

export async function quitarConvenioConcepto(actor: Usuario, idconvenio: number, id: bigint) {
  const x = await convenioConceptoVivo(idconvenio, id);
  await enTransaccion("Conflicto al dar de baja", async (tx) => {
    await tx.convenioConcepto.update({ where: { idconvenioconcepto: id }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Convenios", id, { entidadNombre: `Concepto ${x.concepto.codigo} en ${x.convenio.codigo} desde ${dia(x.vigenteDesde)}` });
  });
}
