import type { Usuario } from "@prisma/client";
import { registrarActividad } from "./auditoria.service";
import { noEncontrado, ServiceError } from "../utils/errores";
import { prisma } from "./prisma";

export interface ActivacionModulo {
  activo: boolean;
  desde: Date | null;
  hasta: Date | null;
}

// Una activación vale si está encendida y la fecha cae dentro de [desde, hasta]
// (extremos opcionales, inclusive). Las fechas son DATE: se compara en UTC.
export function vigenteHoy(a: ActivacionModulo, hoy: Date): boolean {
  if (!a.activo) return false;
  const dia = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate());
  if (a.desde && a.desde.getTime() > dia) return false;
  if (a.hasta && a.hasta.getTime() < dia) return false;
  return true;
}

// Regla de resolución (docs/modelo-de-datos.md §4.1): si existe una fila de la
// EMPRESA para el módulo, manda esa (aunque la del grupo diga lo contrario);
// si no, manda la del GRUPO; sin ninguna fila el módulo está apagado.
export function resolverModulo(
  deEmpresa: ActivacionModulo | undefined,
  deGrupo: ActivacionModulo | undefined,
  hoy: Date
): boolean {
  const aplicable = deEmpresa ?? deGrupo;
  return aplicable ? vigenteHoy(aplicable, hoy) : false;
}

// Códigos de los módulos activos de una empresa a la fecha.
export async function modulosActivosDeEmpresa(idempresa: number, hoy = new Date()): Promise<Set<string>> {
  const empresa = await prisma.empresa.findUnique({ where: { idempresa }, select: { idgrupo: true } });
  if (!empresa) return new Set();

  const filas = await prisma.moduloActivo.findMany({
    where: {
      deletedAt: null,
      OR: [{ idempresa }, { idgrupo: empresa.idgrupo }],
    },
    include: { modulo: true },
  });

  const porModulo = new Map<string, { empresa?: ActivacionModulo; grupo?: ActivacionModulo }>();
  for (const f of filas) {
    const entrada = porModulo.get(f.modulo.codigo) ?? {};
    const act = { activo: f.activo, desde: f.desde, hasta: f.hasta };
    if (f.idempresa !== null) entrada.empresa = act;
    else entrada.grupo = act;
    porModulo.set(f.modulo.codigo, entrada);
  }

  const activos = new Set<string>();
  for (const [codigo, { empresa: e, grupo: g }] of porModulo) {
    if (resolverModulo(e, g, hoy)) activos.add(codigo);
  }
  return activos;
}

// ---------------------------------------------------------------------------
// Administración de activaciones (solo quien tenga modulos.editar / superadmin)
// ---------------------------------------------------------------------------

export async function listarCatalogoModulos() {
  return prisma.modulo.findMany({ where: { deletedAt: null }, orderBy: { idmodulo: "asc" } });
}

// Activaciones crudas de un grupo y de sus empresas, para la pantalla de administración.
export async function listarActivaciones(idgrupo: number) {
  return prisma.moduloActivo.findMany({
    where: { deletedAt: null, OR: [{ idgrupo }, { empresa: { idgrupo } }] },
    include: { modulo: true },
    orderBy: [{ idmodulo: "asc" }],
  });
}

export interface ActivacionInput {
  codigoModulo: string;
  idgrupo?: number;
  idempresa?: number;
  activo: boolean;
  desde?: Date | null;
  hasta?: Date | null;
}

// Crea o actualiza la activación de un módulo para un grupo O una empresa
// (exactamente uno; lo exige también un CHECK en la base).
export async function fijarActivacion(admin: Usuario, input: ActivacionInput) {
  if ((input.idgrupo === undefined) === (input.idempresa === undefined)) {
    throw new ServiceError("Indicá idgrupo o idempresa (uno solo)", 400);
  }
  const modulo = await prisma.modulo.findFirst({ where: { codigo: input.codigoModulo, deletedAt: null } });
  if (!modulo) throw new ServiceError("Módulo inexistente", 400);
  if (input.desde && input.hasta && input.hasta < input.desde) throw new ServiceError("'hasta' no puede ser anterior a 'desde'", 400);

  let idempresaAudit: number | null = null;
  if (input.idempresa !== undefined) {
    const e = await prisma.empresa.findFirst({ where: { idempresa: input.idempresa, deletedAt: null } });
    if (!e) throw noEncontrado("Empresa");
    idempresaAudit = e.idempresa;
  } else {
    const g = await prisma.empresaGrupo.findFirst({ where: { idgrupo: input.idgrupo!, deletedAt: null } });
    if (!g) throw noEncontrado("Grupo");
  }

  const where = { idmodulo: modulo.idmodulo, deletedAt: null, ...(input.idempresa !== undefined ? { idempresa: input.idempresa } : { idgrupo: input.idgrupo }) };
  const previa = await prisma.moduloActivo.findFirst({ where });
  const datos = { activo: input.activo, desde: input.desde ?? null, hasta: input.hasta ?? null };

  return prisma.$transaction(async (tx) => {
    const fila = previa
      ? await tx.moduloActivo.update({ where: { idmoduloactivo: previa.idmoduloactivo }, data: datos })
      : await tx.moduloActivo.create({
          data: { idmodulo: modulo.idmodulo, idgrupo: input.idgrupo ?? null, idempresa: input.idempresa ?? null, ...datos },
        });
    await registrarActividad(tx, admin, previa ? "MODIFICACION" : "ALTA", "Modulos", fila.idmoduloactivo, {
      idempresa: idempresaAudit,
      entidadNombre: `${modulo.codigo} (${input.idempresa !== undefined ? `empresa ${input.idempresa}` : `grupo ${input.idgrupo}`})`,
      cambios: [{ campo: "activo", anterior: previa?.activo ?? null, nuevo: input.activo }],
    });
    return fila;
  });
}
