import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { agregarACartera, gruposDeCartera, gruposVisiblesDeCartera, permisosDeAltaDelEquipo } from "./equipo.service";
import { noEncontrado, ServiceError } from "../utils/errores";

// Grupos que ve un usuario: todos si es superadmin; si no, los suyos (admin de
// grupo) y los de sus empresas directas.
export async function listarGrupos(usuario: Usuario) {
  if (usuario.esSuperadmin) {
    return prisma.empresaGrupo.findMany({ where: { deletedAt: null }, orderBy: { nmgrupo: "asc" } });
  }
  const propio = { idusuario: usuario.idusuario, deletedAt: null };
  const deCartera = await gruposVisiblesDeCartera(usuario.idusuario);
  return prisma.empresaGrupo.findMany({
    where: {
      deletedAt: null,
      OR: [
        { usuarioGrupos: { some: propio } },
        { empresas: { some: { deletedAt: null, usuarioEmpresas: { some: propio } } } },
        ...(deCartera.length > 0 ? [{ idgrupo: { in: deCartera } }] : []),
      ],
    },
    orderBy: { nmgrupo: "asc" },
  });
}

// Crear y editar grupos: el superadmin, o un miembro del equipo de Vetria con `puedeGestionarGrupos`.
// El grupo que crea entra solo en su cartera.
async function exigirGestionDeGrupos(actor: Usuario) {
  if (actor.esSuperadmin) return;
  const alta = await permisosDeAltaDelEquipo(actor.idusuario);
  if (!alta?.puedeGestionarGrupos) throw new ServiceError("No tenés permiso para esta acción", 403);
}

export async function crearGrupo(admin: Usuario, nmgrupo: string) {
  await exigirGestionDeGrupos(admin);
  return prisma.$transaction(async (tx) => {
    const grupo = await tx.empresaGrupo.create({ data: { nmgrupo } });
    if (!admin.esSuperadmin) await agregarACartera(tx, admin.idusuario, { idgrupo: grupo.idgrupo });
    await registrarActividad(tx, admin, "ALTA", "Grupos", grupo.idgrupo, { entidadNombre: grupo.nmgrupo });
    return grupo;
  });
}

export async function editarGrupo(admin: Usuario, idgrupo: number, input: { nmgrupo: string; activo?: boolean }) {
  await exigirGestionDeGrupos(admin);
  if (!admin.esSuperadmin && !(await gruposDeCartera(admin.idusuario)).has(idgrupo)) throw noEncontrado("Grupo");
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
