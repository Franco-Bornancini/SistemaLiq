import type { Prisma, TipoValorParametro, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { dia, enTransaccion, planificarTramo, sinDemo, validarRango, type Vista } from "./vigencias";
import { noEncontrado, ServiceError } from "../utils/errores";

// Parámetros legales (alícuotas, topes, mínimos): GLOBALES, compartidos entre empresas.
// Solo el superadmin los escribe (ver docs/convenios-api.md).

export interface ParametroLegalInput {
  clave: string;
  descripcion?: string | null;
  tipoValor: TipoValorParametro;
  valorNumerico?: string | null;
  valorTexto?: string | null;
  fuente?: string | null;
  vigenteDesde: Date;
  vigenteHasta?: Date | null;
  esDemo?: boolean;
}

function datosValor(i: Pick<ParametroLegalInput, "tipoValor" | "valorNumerico" | "valorTexto">) {
  if (i.tipoValor === "TEXTO") {
    if (!i.valorTexto) throw new ServiceError("Un parámetro de tipo TEXTO necesita 'valorTexto'", 400);
    return { tipoValor: i.tipoValor, valorTexto: i.valorTexto, valorNumerico: null };
  }
  if (i.valorNumerico === null || i.valorNumerico === undefined) throw new ServiceError(`Un parámetro de tipo ${i.tipoValor} necesita 'valorNumerico'`, 400);
  return { tipoValor: i.tipoValor, valorNumerico: i.valorNumerico, valorTexto: null };
}

export async function listarParametros(vista: Vista, f: { clave?: string; q?: string; fecha?: Date }) {
  const where: Prisma.ParametroLegalWhereInput = {
    deletedAt: null,
    ...sinDemo(vista),
    ...(f.clave ? { clave: f.clave } : {}),
    ...(f.q ? { OR: [{ clave: { contains: f.q, mode: "insensitive" } }, { descripcion: { contains: f.q, mode: "insensitive" } }] } : {}),
    ...(f.fecha ? { vigenteDesde: { lte: f.fecha }, AND: [{ OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: f.fecha } }] }] } : {}),
  };
  return prisma.parametroLegal.findMany({ where, orderBy: [{ clave: "asc" }, { vigenteDesde: "desc" }], take: 1000 });
}

export async function crearParametro(actor: Usuario, input: ParametroLegalInput) {
  const valor = datosValor(input);
  return enTransaccion("Ya existe ese parámetro", async (tx) => {
    const existentes = await tx.parametroLegal.findMany({ where: { clave: input.clave, deletedAt: null } });
    const { cerrar } = planificarTramo(existentes.map((p) => ({ id: p.idparametro, vigenteDesde: p.vigenteDesde, vigenteHasta: p.vigenteHasta })), input);
    if (cerrar) await tx.parametroLegal.update({ where: { idparametro: cerrar.id }, data: { vigenteHasta: cerrar.vigenteHasta } });
    const p = await tx.parametroLegal.create({
      data: {
        clave: input.clave,
        descripcion: input.descripcion ?? null,
        fuente: input.fuente ?? null,
        vigenteDesde: input.vigenteDesde,
        vigenteHasta: input.vigenteHasta ?? null,
        esDemo: input.esDemo ?? existentes[0]?.esDemo ?? false,
        ...valor,
      },
    });
    await registrarActividad(tx, actor, "ALTA", "Parametros", p.idparametro, {
      entidadNombre: `${p.clave} desde ${dia(p.vigenteDesde)}`,
      cambios: { valor: p.valorNumerico?.toFixed() ?? p.valorTexto, ...(cerrar ? { tramoCerrado: String(cerrar.id), cerradoHasta: dia(cerrar.vigenteHasta) } : {}) },
    });
    return p;
  });
}

async function parametroVivo(id: bigint) {
  const p = await prisma.parametroLegal.findFirst({ where: { idparametro: id, deletedAt: null } });
  if (!p) throw noEncontrado("Parámetro");
  return p;
}

// Corrige un tramo ya cargado (error de tipeo, fuente, fin de vigencia). La clave y el
// inicio no se cambian: eso es otro tramo.
export async function editarParametro(actor: Usuario, id: bigint, input: Omit<ParametroLegalInput, "clave" | "vigenteDesde" | "esDemo">) {
  const previo = await parametroVivo(id);
  const vigenteHasta = input.vigenteHasta === undefined ? previo.vigenteHasta : input.vigenteHasta;
  validarRango({ vigenteDesde: previo.vigenteDesde, vigenteHasta });
  const datos = { ...datosValor(input), descripcion: input.descripcion ?? null, fuente: input.fuente ?? null, vigenteHasta };
  return enTransaccion("Ya existe ese parámetro", async (tx) => {
    const p = await tx.parametroLegal.update({ where: { idparametro: id }, data: datos });
    await registrarActividad(tx, actor, "MODIFICACION", "Parametros", id, {
      entidadNombre: `${p.clave} desde ${dia(p.vigenteDesde)}`,
      cambios: diffCampos(previo, p, ["tipoValor", "valorNumerico", "valorTexto", "descripcion", "fuente", "vigenteHasta"]),
    });
    return p;
  });
}

export async function eliminarParametro(actor: Usuario, id: bigint) {
  const p = await parametroVivo(id);
  await enTransaccion("Ya existe ese parámetro", async (tx) => {
    await tx.parametroLegal.update({ where: { idparametro: id }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Parametros", id, { entidadNombre: `${p.clave} desde ${dia(p.vigenteDesde)}` });
  });
}
