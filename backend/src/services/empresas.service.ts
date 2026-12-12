import type { ModalidadEmpresa, Prisma, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { resolverAccesoEmpresas, resolverPermisosDeGrupos } from "./permisos.service";
import { noEncontrado, ServiceError } from "../utils/errores";

export interface EmpresaInput {
  idgrupo: number;
  nmempresa: string;
  razonSocial: string;
  cuit: string;
  idcondicioniva?: number | null;
  telefono?: string | null;
  email?: string | null;
  // Omitida: al crear es AUTOGESTION y al editar no cambia.
  modalidad?: ModalidadEmpresa;
}

const CAMPOS_AUDITADOS = ["idgrupo", "nmempresa", "razonSocial", "cuit", "idcondicioniva", "telefono", "email", "modalidad"];

// Alta y edición de empresas: las hace el superadmin o quien tenga `empresas.crear` /
// `empresas.editar` COMO MIEMBRO DEL GRUPO (usuario_grupo). Un grupo en el que no es
// miembro responde 404 (no se revela que existe); siendo miembro sin el permiso, 403.
async function exigirPermisoEnGrupo(actor: Usuario, idgrupo: number, clave: "empresas.crear" | "empresas.editar") {
  if (actor.esSuperadmin) return;
  const permisos = (await resolverPermisosDeGrupos(actor.idusuario)).get(idgrupo);
  if (!permisos) throw noEncontrado("Grupo");
  if (!permisos.has(clave)) throw new ServiceError("No tenés permiso para esta acción", 403);
}

// Visibilidad por membresía (no por permiso de rol): el superadmin ve todas, un
// admin de grupo las de su holding, un usuario de empresa solo las suyas.
export async function listarEmpresas(usuario: Usuario) {
  const acceso = await resolverAccesoEmpresas(usuario.idusuario, usuario.esSuperadmin);
  if (acceso.size === 0) return [];
  return prisma.empresa.findMany({
    where: { idempresa: { in: [...acceso.keys()] }, deletedAt: null },
    include: { grupo: { select: { idgrupo: true, nmgrupo: true } } },
    orderBy: { nmempresa: "asc" },
  });
}

// 404 (no 403) si la empresa existe pero el usuario no tiene acceso.
export async function obtenerEmpresa(usuario: Usuario, idempresa: number) {
  const acceso = await resolverAccesoEmpresas(usuario.idusuario, usuario.esSuperadmin);
  if (!acceso.has(idempresa)) throw noEncontrado("Empresa");
  const empresa = await prisma.empresa.findFirst({ where: { idempresa, deletedAt: null }, include: { grupo: true } });
  if (!empresa) throw noEncontrado("Empresa");
  return empresa;
}

// Cada empresa recibe su propia copia de los roles plantilla (con sus permisos),
// que sus admins pueden personalizar sin afectar a las demás. usuario_grupo.idrol
// sigue apuntando siempre a plantillas.
export async function clonarRolesPlantilla(idempresa: number, tx: Prisma.TransactionClient) {
  const plantillas = await tx.rol.findMany({
    where: { idempresa: null, deletedAt: null },
    include: { rolPermisos: { where: { deletedAt: null } } },
  });
  // Un solo INSERT anidado por rol (rol + sus permisos): menos viajes a la base.
  for (const p of plantillas) {
    await tx.rol.create({
      data: {
        nmrol: p.nmrol,
        idempresa,
        rolPermisos: { create: p.rolPermisos.map((rp) => ({ idpermiso: rp.idpermiso })) },
      },
    });
  }
}

async function validarGrupoYCuit(input: EmpresaInput, idempresaActual?: number) {
  const grupo = await prisma.empresaGrupo.findFirst({ where: { idgrupo: input.idgrupo, deletedAt: null } });
  if (!grupo) throw new ServiceError("El grupo no existe", 400);
  const duplicada = await prisma.empresa.findFirst({
    where: { cuit: input.cuit, deletedAt: null, ...(idempresaActual ? { idempresa: { not: idempresaActual } } : {}) },
  });
  if (duplicada) throw new ServiceError("Ya existe una empresa con ese CUIT", 409);
}

export async function crearEmpresa(admin: Usuario, input: EmpresaInput) {
  await exigirPermisoEnGrupo(admin, input.idgrupo, "empresas.crear");
  await validarGrupoYCuit(input);
  return prisma.$transaction(async (tx) => {
    const empresa = await tx.empresa.create({
      data: {
        idgrupo: input.idgrupo,
        nmempresa: input.nmempresa,
        razonSocial: input.razonSocial,
        cuit: input.cuit,
        idcondicioniva: input.idcondicioniva ?? null,
        telefono: input.telefono ?? null,
        email: input.email ?? null,
        modalidad: input.modalidad ?? "AUTOGESTION",
      },
    });
    await clonarRolesPlantilla(empresa.idempresa, tx);
    await registrarActividad(tx, admin, "ALTA", "Empresas", empresa.idempresa, {
      idempresa: empresa.idempresa,
      entidadNombre: empresa.nmempresa,
      cambios: [
        { campo: "cuit", anterior: null, nuevo: empresa.cuit },
        { campo: "modalidad", anterior: null, nuevo: empresa.modalidad },
      ],
    });
    return empresa;
  });
}

export async function editarEmpresa(admin: Usuario, idempresa: number, input: EmpresaInput) {
  // Quien no es superadmin solo ve (y por lo tanto solo puede editar) lo que le toca: una
  // empresa ajena es 404 antes de cualquier otro chequeo.
  if (!admin.esSuperadmin && !(await resolverAccesoEmpresas(admin.idusuario, false)).has(idempresa)) throw noEncontrado("Empresa");
  const existente = await prisma.empresa.findFirst({ where: { idempresa, deletedAt: null } });
  if (!existente) throw noEncontrado("Empresa");
  await exigirPermisoEnGrupo(admin, existente.idgrupo, "empresas.editar");
  // Pasarla a otra cuenta exige poder editar empresas también en la de destino.
  if (input.idgrupo !== existente.idgrupo) await exigirPermisoEnGrupo(admin, input.idgrupo, "empresas.editar");
  await validarGrupoYCuit(input, idempresa);

  // Se normaliza el lado "nuevo" igual que antes de escribir (vacío -> null).
  const nuevo = {
    idgrupo: input.idgrupo,
    nmempresa: input.nmempresa,
    razonSocial: input.razonSocial,
    cuit: input.cuit,
    idcondicioniva: input.idcondicioniva ?? null,
    telefono: input.telefono || null,
    email: input.email || null,
    modalidad: input.modalidad ?? existente.modalidad,
  };
  const cambios = diffCampos(existente as unknown as Record<string, unknown>, nuevo, CAMPOS_AUDITADOS);

  return prisma.$transaction(async (tx) => {
    const empresa = await tx.empresa.update({ where: { idempresa }, data: nuevo });
    if (cambios.length > 0) {
      await registrarActividad(tx, admin, "MODIFICACION", "Empresas", idempresa, { idempresa, entidadNombre: empresa.nmempresa, cambios });
    }
    return empresa;
  });
}

// Suspender es distinto de dar de baja: la empresa sigue existiendo y visible,
// pero nadie que no sea superadmin puede operar bajo ella.
export async function cambiarEstadoEmpresa(admin: Usuario, idempresa: number, activa: boolean) {
  const existente = await prisma.empresa.findFirst({ where: { idempresa, deletedAt: null } });
  if (!existente) throw noEncontrado("Empresa");
  if (existente.activa === activa) return existente;
  return prisma.$transaction(async (tx) => {
    const empresa = await tx.empresa.update({ where: { idempresa }, data: { activa } });
    await registrarActividad(tx, admin, "MODIFICACION", "Empresas", idempresa, {
      idempresa,
      entidadNombre: empresa.nmempresa,
      cambios: [{ campo: "activa", anterior: existente.activa, nuevo: activa }],
    });
    return empresa;
  });
}

export async function eliminarEmpresa(admin: Usuario, idempresa: number) {
  const existente = await prisma.empresa.findFirst({ where: { idempresa, deletedAt: null } });
  if (!existente) throw noEncontrado("Empresa");
  const tieneLegajos = await prisma.legajo.count({ where: { idempresa, deletedAt: null } });
  if (tieneLegajos > 0) throw new ServiceError("No se puede dar de baja una empresa con legajos activos", 409);
  await prisma.$transaction(async (tx) => {
    await tx.empresa.update({ where: { idempresa }, data: { deletedAt: new Date() } });
    await registrarActividad(tx, admin, "BAJA", "Empresas", idempresa, { idempresa, entidadNombre: existente.nmempresa });
  });
}
