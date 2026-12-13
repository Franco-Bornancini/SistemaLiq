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

// Códigos de los módulos activos a la fecha para VARIAS empresas, en una consulta.
export async function modulosActivosDeEmpresas(idempresas: number[], hoy = new Date()): Promise<Map<number, Set<string>>> {
  if (idempresas.length === 0) return new Map();
  const filas = await prisma.$queryRaw<
    { idempresa: number; codigo: string; de_empresa: boolean; activo: boolean; desde: Date | null; hasta: Date | null }[]
  >`
    SELECT e.idempresa, m.codigo, ma.idempresa IS NOT NULL AS de_empresa, ma.activo, ma.desde, ma.hasta
    FROM empresas e
    JOIN modulos_activos ma ON ma.deleted_at IS NULL AND (ma.idempresa = e.idempresa OR ma.idgrupo = e.idgrupo)
    JOIN modulos m ON m.idmodulo = ma.idmodulo
    WHERE e.idempresa = ANY(${idempresas}::bigint[])
  `;

  const porClave = new Map<string, { idempresa: number; codigo: string; empresa?: ActivacionModulo; grupo?: ActivacionModulo }>();
  for (const f of filas) {
    const clave = `${f.idempresa}:${f.codigo}`;
    const entrada = porClave.get(clave) ?? { idempresa: f.idempresa, codigo: f.codigo };
    entrada[f.de_empresa ? "empresa" : "grupo"] = { activo: f.activo, desde: f.desde, hasta: f.hasta };
    porClave.set(clave, entrada);
  }

  const activos = new Map<number, Set<string>>(idempresas.map((id) => [id, new Set<string>()]));
  for (const { idempresa, codigo, empresa, grupo } of porClave.values()) {
    if (resolverModulo(empresa, grupo, hoy)) activos.get(idempresa)!.add(codigo);
  }
  return activos;
}

export async function modulosActivosDeEmpresa(idempresa: number, hoy = new Date()): Promise<Set<string>> {
  return (await modulosActivosDeEmpresas([idempresa], hoy)).get(idempresa)!;
}

// Módulos que se pueden USAR en la empresa: los activos, y si quien mira es del equipo de Vetria
// entrando por su cartera, solo los que además tiene asignados.
export async function modulosEfectivosDeEmpresa(idempresa: number, permitidos?: ReadonlySet<string>): Promise<Set<string>> {
  const activos = await modulosActivosDeEmpresa(idempresa);
  return permitidos ? new Set([...activos].filter((c) => permitidos.has(c))) : activos;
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
