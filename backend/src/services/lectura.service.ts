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
  return prisma.permiso.findMany({ where: { deletedAt: null, clave: { notIn: ["catalogo.editar", "catalogo.ver"] } }, orderBy: { idpermiso: "asc" }, select: { idpermiso: true, clave: true, nmpermiso: true, modulo: true } });
}

// Quienes tienen acceso a la empresa activa, con su `origen`:
//  - 'empresa': membresía directa (usuario_empresa), con un rol que es copia de la empresa.
//  - 'grupo': entran por la cuenta (usuario_grupo): administran todas las empresas del grupo; su rol es
//    una plantilla. Si alguien tiene las dos, vale la directa (como al autorizar).
//  - 'equipo': miembros del equipo de Vetria que tienen esta empresa en su cartera (por la empresa o por
//    su grupo). No son de la empresa y no se editan desde acá; se muestran para que el cliente sepa
//    quién de Vetria puede entrar (sus ingresos quedan en la auditoría).
// Los superadmin (personal de sistema) no figuran salvo para otro superadmin: su acceso queda como
// ACCESO_EQUIPO en la auditoría. Siempre filtrado por empresa: nunca se devuelve un usuario de otra empresa.
export async function listarUsuariosDeEmpresa(idempresa: number, opciones: { incluirSuperadmins?: boolean } = {}) {
  const sinSuper = opciones.incluirSuperadmins ? {} : { esSuperadmin: false };
  const empresa = await prisma.empresa.findFirst({ where: { idempresa, deletedAt: null }, select: { idgrupo: true, grupo: { select: { nmgrupo: true } } } });
  const [directos, porGrupo, delEquipo] = await Promise.all([
    prisma.usuarioEmpresa.findMany({
      where: { idempresa, deletedAt: null, usuario: { deletedAt: null, ...sinSuper } },
      include: { usuario: true, rol: true },
    }),
    empresa
      ? prisma.usuarioGrupo.findMany({
          where: { idgrupo: empresa.idgrupo, deletedAt: null, usuario: { deletedAt: null, ...sinSuper } },
          include: { usuario: true, rol: true },
        })
      : Promise.resolve([]),
    empresa
      ? prisma.equipoMiembro.findMany({
          where: {
            deletedAt: null,
            usuario: { deletedAt: null, ...sinSuper },
            // Con cartera en la empresa (o su grupo), o con alcance «todas en solo lectura».
            OR: [
              { alcanceEmpresas: "TODAS_LECTURA" },
              { usuario: { equipoCartera: { some: { deletedAt: null, OR: [{ idempresa }, { idgrupo: empresa.idgrupo }] } } } },
            ],
          },
          include: { usuario: true, rol: true },
        })
      : Promise.resolve([]),
  ]);
  const idsDirectos = new Set(directos.map((d) => d.idusuario));
  const idsPorGrupo = new Set(porGrupo.map((g) => g.idusuario));
  const filas = [
    ...directos.map((f) => ({ f, origen: "empresa" as const })),
    ...porGrupo.filter((g) => !idsDirectos.has(g.idusuario)).map((f) => ({ f, origen: "grupo" as const })),
    ...delEquipo.filter((m) => !idsDirectos.has(m.idusuario) && !idsPorGrupo.has(m.idusuario)).map((f) => ({ f, origen: "equipo" as const })),
  ];
  return filas
    .map(({ f, origen }) => ({
      idusuario: f.usuario.idusuario,
      nmusuario: f.usuario.nmusuario,
      nombreCompleto: f.usuario.nombreCompleto,
      email: f.usuario.email,
      dni: f.usuario.dni,
      telefono: f.usuario.telefono,
      activo: f.usuario.activo,
      ultimoIngreso: f.usuario.lastSignInAt,
      alta: f.usuario.createdAt,
      idrol: f.rol.idrol,
      nmrol: f.rol.nmrol,
      origen,
      nmgrupo: origen === "grupo" ? (empresa?.grupo.nmgrupo ?? null) : null,
    }))
    .sort((a, b) => (a.nombreCompleto ?? a.nmusuario).localeCompare(b.nombreCompleto ?? b.nmusuario, "es"));
}

export async function obtenerUsuarioDeEmpresa(idempresa: number, idusuario: number, opciones: { incluirSuperadmins?: boolean } = {}) {
  const fila = (await listarUsuariosDeEmpresa(idempresa, opciones)).find((u) => u.idusuario === idusuario);
  if (!fila) throw noEncontrado("Usuario");
  // Excepciones ALLOW/DENY de la persona en esta empresa (solo las cuentas de la empresa las tienen).
  const excepciones = await prisma.usuarioEmpresaPermiso.findMany({
    where: { idempresa, idusuario, deletedAt: null },
    include: { permiso: { select: { clave: true } } },
  });
  return { ...fila, excepciones: excepciones.map((e) => ({ clave: e.permiso.clave, tipo: e.tipo })) };
}
