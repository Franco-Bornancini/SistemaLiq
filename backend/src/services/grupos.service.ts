import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { noEncontrado } from "../utils/errores";

// Grupos que ve un usuario: todos si es superadmin; si no, los suyos (admin de
// grupo) y los de sus empresas directas.
export async function listarGrupos(usuario: Usuario) {
  if (usuario.esSuperadmin) {
    return prisma.empresaGrupo.findMany({ where: { deletedAt: null }, orderBy: { nmgrupo: "asc" } });
  }
  const [deGrupo, deEmpresa] = await Promise.all([
    prisma.usuarioGrupo.findMany({ where: { idusuario: usuario.idusuario, deletedAt: null }, select: { idgrupo: true } }),
    prisma.usuarioEmpresa.findMany({
      where: { idusuario: usuario.idusuario, deletedAt: null, empresa: { deletedAt: null } },
      select: { empresa: { select: { idgrupo: true } } },
    }),
  ]);
  const ids = new Set([...deGrupo.map((g) => g.idgrupo), ...deEmpresa.map((e) => e.empresa.idgrupo)]);
  if (ids.size === 0) return [];
  return prisma.empresaGrupo.findMany({ where: { idgrupo: { in: [...ids] }, deletedAt: null }, orderBy: { nmgrupo: "asc" } });
}

export async function crearGrupo(admin: Usuario, nmgrupo: string) {
  return prisma.$transaction(async (tx) => {
    const grupo = await tx.empresaGrupo.create({ data: { nmgrupo } });
    await registrarActividad(tx, admin, "ALTA", "Grupos", grupo.idgrupo, { entidadNombre: grupo.nmgrupo });
    return grupo;
  });
}

export async function editarGrupo(admin: Usuario, idgrupo: number, input: { nmgrupo: string; activo?: boolean }) {
  const existente = await prisma.empresaGrupo.findFirst({ where: { idgrupo, deletedAt: null } });
  if (!existente) throw noEncontrado("Grupo");
  const nuevo = { nmgrupo: input.nmgrupo, activo: input.activo ?? existente.activo };
  const cambios = diffCampos(existente as unknown as Record<string, unknown>, nuevo, ["nmgrupo", "activo"]);
  return prisma.$transaction(async (tx) => {
    const grupo = await tx.empresaGrupo.update({ where: { idgrupo }, data: nuevo });
    if (cambios.length > 0) await registrarActividad(tx, admin, "MODIFICACION", "Grupos", idgrupo, { entidadNombre: grupo.nmgrupo, cambios });
    return grupo;
  });
}
