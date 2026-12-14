import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { noEncontrado, ServiceError } from "../utils/errores";

// Catálogos PROPIOS de cada empresa: establecimientos, centros de costo y puestos.
// Mismo molde para los tres; todo se filtra por la empresa activa.
const CONFIG = {
  "centros-costo": { modelo: "centroCosto", pk: "idcentrocosto", nombre: "nmcentrocosto", conCodigo: true, etiqueta: "Centro de costo" },
  establecimientos: { modelo: "establecimiento", pk: "idestablecimiento", nombre: "nmestablecimiento", conCodigo: true, etiqueta: "Establecimiento" },
  puestos: { modelo: "puesto", pk: "idpuesto", nombre: "nmpuesto", conCodigo: false, etiqueta: "Puesto" },
} as const;
export type TipoCatalogo = keyof typeof CONFIG;
export const TIPOS_CATALOGO = Object.keys(CONFIG) as TipoCatalogo[];

// Prisma tipa cada delegate distinto; para un molde común se usa una vista mínima.
function delegado(tipo: TipoCatalogo) {
  return (prisma as unknown as Record<string, any>)[CONFIG[tipo].modelo];
}

export async function listarCatalogo(tipo: TipoCatalogo, idempresa: number) {
  return delegado(tipo).findMany({ where: { idempresa, deletedAt: null }, orderBy: { [CONFIG[tipo].nombre]: "asc" } });
}

export async function guardarCatalogo(
  actor: Usuario,
  tipo: TipoCatalogo,
  idempresa: number,
  input: { nombre: string; codigo?: string | null; activo?: boolean },
  id?: number | bigint
) {
  const c = CONFIG[tipo];
  if (c.conCodigo && !input.codigo) throw new ServiceError("El código es obligatorio", 400);
  const d = delegado(tipo);
  const datos = { [c.nombre]: input.nombre, ...(c.conCodigo ? { codigo: input.codigo } : {}), ...(input.activo !== undefined ? { activo: input.activo } : {}) };

  if (id !== undefined) {
    const previo = await d.findFirst({ where: { [c.pk]: id, idempresa, deletedAt: null } });
    if (!previo) throw noEncontrado(c.etiqueta);
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const t = (tx as unknown as Record<string, any>)[c.modelo];
      const fila = id === undefined ? await t.create({ data: { ...datos, idempresa } }) : await t.update({ where: { [c.pk]: id }, data: datos });
      await registrarActividad(tx, actor, id === undefined ? "ALTA" : "MODIFICACION", "Catalogos", fila[c.pk], {
        idempresa,
        entidadNombre: `${c.etiqueta}: ${input.nombre}`,
      });
      return fila;
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ServiceError(`Ya existe un ${c.etiqueta.toLowerCase()} con ese código`, 409);
    throw e;
  }
}

export async function eliminarCatalogo(actor: Usuario, tipo: TipoCatalogo, idempresa: number, id: number | bigint) {
  const c = CONFIG[tipo];
  const d = delegado(tipo);
  const fila = await d.findFirst({ where: { [c.pk]: id, idempresa, deletedAt: null } });
  if (!fila) throw noEncontrado(c.etiqueta);
  // No se borra algo que un legajo usa hoy.
  const campo = { "centros-costo": "idcentrocosto", establecimientos: "idestablecimiento", puestos: "idpuesto" }[tipo];
  const enUso = await prisma.legajoCondicion.count({ where: { idempresa, deletedAt: null, vigenteHasta: null, [campo]: id } });
  if (enUso > 0) throw new ServiceError(`${c.etiqueta} en uso por ${enUso} legajo(s): reasignalos antes`, 409);
  await prisma.$transaction(async (tx) => {
    await (tx as unknown as Record<string, any>)[c.modelo].update({ where: { [c.pk]: id }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Catalogos", fila[c.pk], { idempresa, entidadNombre: `${c.etiqueta}: ${fila[c.nombre]}` });
  });
}

// Catálogos GLOBALES para armar formularios (los administra Vetria desde «Catálogos generales», no cada empresa;
// lo desactivado no se ofrece).
// Los datos demo (es_demo) se muestran solo a empresas demo: un cliente real no los ve mezclados.
export async function catalogosGlobales(incluirDemo: boolean) {
  const sinDemo = incluirDemo ? {} : { esDemo: false };
  const [convenios, obrasSociales, sindicatos, bancos, motivosEgreso, estadosCiviles, provincias, tiposNovedad] = await Promise.all([
    prisma.convenio.findMany({ where: { deletedAt: null, activo: true, ...sinDemo }, include: { categorias: { where: { deletedAt: null, activa: true }, orderBy: { orden: "asc" } } }, orderBy: { nmconvenio: "asc" } }),
    prisma.obraSocial.findMany({ where: { deletedAt: null, activo: true, ...sinDemo }, orderBy: { nmobrasocial: "asc" } }),
    prisma.sindicato.findMany({ where: { deletedAt: null, activo: true, ...sinDemo }, orderBy: { nmsindicato: "asc" } }),
    prisma.banco.findMany({ where: { deletedAt: null, activo: true, ...sinDemo }, orderBy: { nmbanco: "asc" } }),
    prisma.motivoEgreso.findMany({ where: { deletedAt: null, activo: true }, orderBy: { idmotivoegreso: "asc" } }),
    prisma.estadoCivil.findMany({ where: { deletedAt: null }, orderBy: { idestadocivil: "asc" } }),
    prisma.provincia.findMany({ where: { deletedAt: null, activo: true }, orderBy: { nmprovincia: "asc" } }),
    prisma.tipoNovedad.findMany({ where: { deletedAt: null, activo: true, idempresa: null }, orderBy: { idtiponovedad: "asc" } }),
  ]);
  return { convenios, obrasSociales, sindicatos, bancos, motivosEgreso, estadosCiviles, provincias, tiposNovedad };
}
