import { prisma } from "./prisma";
import { noEncontrado } from "../utils/errores";

// Roles propios de la empresa activa (copias de las plantillas) con sus permisos.
export async function listarRolesDeEmpresa(idempresa: number) {
  const roles = await prisma.rol.findMany({
    where: { idempresa, deletedAt: null },
    include: { rolPermisos: { where: { deletedAt: null }, include: { permiso: { select: { clave: true } } } } },
    orderBy: { nmrol: "asc" },
  });
  return roles.map((r) => ({ idrol: r.idrol, nmrol: r.nmrol, permisos: r.rolPermisos.map((rp) => rp.permiso.clave).sort() }));
}

export async function listarPermisos() {
  return prisma.permiso.findMany({ where: { deletedAt: null }, orderBy: { idpermiso: "asc" }, select: { idpermiso: true, clave: true, nmpermiso: true, modulo: true } });
}

// Usuarios con membresía directa en la empresa activa. Siempre filtrado por
// idempresa: nunca se devuelve un usuario de otra empresa.
export async function listarUsuariosDeEmpresa(idempresa: number) {
  const filas = await prisma.usuarioEmpresa.findMany({
    where: { idempresa, deletedAt: null, usuario: { deletedAt: null } },
    include: { usuario: true, rol: true },
    orderBy: { usuario: { nombreCompleto: "asc" } },
  });
  return filas.map((f) => ({
    idusuario: f.usuario.idusuario,
    nmusuario: f.usuario.nmusuario,
    nombreCompleto: f.usuario.nombreCompleto,
    email: f.usuario.email,
    activo: f.usuario.activo,
    idrol: f.rol.idrol,
    nmrol: f.rol.nmrol,
  }));
}

export async function obtenerUsuarioDeEmpresa(idempresa: number, idusuario: number) {
  const fila = (await listarUsuariosDeEmpresa(idempresa)).find((u) => u.idusuario === idusuario);
  if (!fila) throw noEncontrado("Usuario");
  return fila;
}
