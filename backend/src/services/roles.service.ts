import type { Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { registrarActividad } from "./auditoria.service";
import { resolverEmpresaYPermisos } from "./permisos.service";
import { modulosActivosDeEmpresa } from "./modulos.service";
import { permisosSinModulo } from "./modulosPermisos";
import { noEncontrado, ServiceError } from "../utils/errores";

async function rolDeEmpresa(idrol: number, idempresa: number) {
  const rol = await prisma.rol.findFirst({
    where: { idrol, idempresa, deletedAt: null },
    include: { rolPermisos: { where: { deletedAt: null }, include: { permiso: true } } },
  });
  if (!rol) throw noEncontrado("Rol");
  return rol;
}

// Resuelve claves a ids y rechaza las inexistentes. Anti-escalada: un admin no
// puede dar a un rol permisos que él mismo no tiene en la empresa.
// Además, la empresa solo puede asignar permisos de módulos que tiene habilitados (los permisos que el rol
// YA tenía no se tocan: un rol clonado de la plantilla trae de todo). El superadmin no tiene ese límite.
async function permisosPedidos(actor: Usuario, idempresa: number, claves: string[], yaTenidos: ReadonlySet<string> = new Set()) {
  const unicas = [...new Set(claves)];
  const permisos = await prisma.permiso.findMany({ where: { clave: { in: unicas }, deletedAt: null } });
  if (permisos.length !== unicas.length) throw new ServiceError("Hay permisos inexistentes en la lista", 400);
  if (!actor.esSuperadmin) {
    const propios = (await resolverEmpresaYPermisos(actor.idusuario, idempresa))?.permisos ?? new Set<string>();
    const faltan = unicas.filter((c) => !propios.has(c));
    if (faltan.length > 0) throw new ServiceError(`No podés otorgar permisos que no tenés: ${faltan.join(", ")}`, 403);
    const nuevos = unicas.filter((c) => !yaTenidos.has(c));
    const fueraDeModulo = permisosSinModulo(nuevos, await modulosActivosDeEmpresa(idempresa));
    if (fueraDeModulo.length > 0) {
      throw new ServiceError(`Esos permisos son de módulos que la empresa no tiene habilitados: ${fueraDeModulo.join(", ")}`, 400);
    }
  }
  return permisos;
}

export async function crearRol(actor: Usuario, idempresa: number, nmrol: string, claves: string[]) {
  const permisos = await permisosPedidos(actor, idempresa, claves);
  const duplicado = await prisma.rol.findFirst({ where: { idempresa, nmrol, deletedAt: null } });
  if (duplicado) throw new ServiceError("Ya existe un rol con ese nombre en la empresa", 409);
  return prisma.$transaction(async (tx) => {
    const rol = await tx.rol.create({ data: { nmrol, idempresa } });
    await tx.rolPermiso.createMany({ data: permisos.map((p) => ({ idrol: rol.idrol, idpermiso: p.idpermiso })) });
    await registrarActividad(tx, actor, "ALTA", "Roles", rol.idrol, {
      idempresa,
      entidadNombre: rol.nmrol,
      cambios: [{ campo: "permisos", anterior: [], nuevo: permisos.map((p) => p.clave).sort() }],
    });
    return { idrol: rol.idrol };
  });
}

// Edita nombre y permisos de un rol de la empresa. `aplicarACascada`:
//  - true: la nueva versión llega a TODOS los usuarios con ese rol, incluso los
//    que habían quedado congelados en una edición anterior (se descongelan).
//  - false: antes de pisar los permisos se fotografía la versión VIEJA para cada
//    usuario "en vivo" con ese rol y se lo marca congelado; los que ya estaban
//    congelados conservan su foto anterior. Recién después se cambia el rol.
// Un rol "en vivo" sigue siempre a rol_permisos; uno congelado sigue su foto.
export async function editarRol(
  actor: Usuario,
  idempresa: number,
  idrol: number,
  input: { nmrol: string; claves: string[]; aplicarACascada: boolean }
) {
  const rol = await rolDeEmpresa(idrol, idempresa);
  const nuevos = await permisosPedidos(actor, idempresa, input.claves, new Set(rol.rolPermisos.map((rp) => rp.permiso.clave)));
  const idsViejos = new Set(rol.rolPermisos.map((rp) => rp.idpermiso));
  const idsNuevos = new Set(nuevos.map((p) => p.idpermiso));

  // Si el actor tiene este rol y le sacan permisos, no se autoprotege: pero no puede
  // quitarse a sí mismo la capacidad de administrar roles sin querer.
  if (!actor.esSuperadmin) {
    const propio = await prisma.usuarioEmpresa.findFirst({ where: { idusuario: actor.idusuario, idempresa, idrol, deletedAt: null } });
    const clavesNuevas = new Set(nuevos.map((p) => p.clave));
    if (propio && !clavesNuevas.has("roles.editar")) {
      throw new ServiceError("No podés quitarle 'roles.editar' al rol que vos usás", 400);
    }
  }

  const agregados = nuevos.filter((p) => !idsViejos.has(p.idpermiso)).map((p) => p.clave).sort();
  const quitados = rol.rolPermisos.filter((rp) => !idsNuevos.has(rp.idpermiso)).map((rp) => rp.permiso.clave).sort();
  const cambiaNombre = input.nmrol !== rol.nmrol;
  if (!cambiaNombre && agregados.length === 0 && quitados.length === 0) return { idrol, cambios: false };

  await prisma.$transaction(async (tx) => {
    const miembros = await tx.usuarioEmpresa.findMany({ where: { idempresa, idrol, deletedAt: null } });

    if (input.aplicarACascada) {
      const idsMiembros = miembros.filter((m) => m.congelado).map((m) => m.idusuario);
      if (idsMiembros.length > 0) {
        await tx.usuarioPermisoCongelado.deleteMany({ where: { idempresa, idusuario: { in: idsMiembros } } });
        await tx.usuarioEmpresa.updateMany({ where: { idempresa, idrol, idusuario: { in: idsMiembros } }, data: { congelado: false } });
      }
    } else {
      const enVivo = miembros.filter((m) => !m.congelado);
      if (enVivo.length > 0 && idsViejos.size > 0) {
        await tx.usuarioPermisoCongelado.createMany({
          data: enVivo.flatMap((m) => [...idsViejos].map((idpermiso) => ({ idusuario: m.idusuario, idempresa, idpermiso }))),
        });
      }
      if (enVivo.length > 0) {
        await tx.usuarioEmpresa.updateMany({
          where: { idempresa, idrol, idusuario: { in: enVivo.map((m) => m.idusuario) } },
          data: { congelado: true },
        });
      }
    }

    await tx.rol.update({ where: { idrol }, data: { nmrol: input.nmrol } });
    await tx.rolPermiso.deleteMany({ where: { idrol } });
    if (nuevos.length > 0) {
      await tx.rolPermiso.createMany({ data: nuevos.map((p) => ({ idrol, idpermiso: p.idpermiso })) });
    }

    await registrarActividad(tx, actor, "MODIFICACION", "Roles", idrol, {
      idempresa,
      entidadNombre: input.nmrol,
      cambios: [
        ...(cambiaNombre ? [{ campo: "nmrol", anterior: rol.nmrol, nuevo: input.nmrol }] : []),
        ...(agregados.length || quitados.length
          ? [{ campo: "permisos", anterior: { quitados }, nuevo: { agregados, cascada: input.aplicarACascada } }]
          : []),
      ],
    });
  });
  return { idrol, cambios: true };
}

export async function eliminarRol(actor: Usuario, idempresa: number, idrol: number) {
  const rol = await rolDeEmpresa(idrol, idempresa);
  const enUso = await prisma.usuarioEmpresa.count({ where: { idempresa, idrol, deletedAt: null } });
  if (enUso > 0) throw new ServiceError(`El rol está asignado a ${enUso} usuario(s): reasignalos antes de borrarlo`, 409);
  await prisma.$transaction(async (tx) => {
    await tx.rol.update({ where: { idrol }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, actor, "BAJA", "Roles", idrol, { idempresa, entidadNombre: rol.nmrol });
  });
}
