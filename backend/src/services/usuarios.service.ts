import type { TipoPermisoOverride, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { supabaseAdmin } from "./supabase";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { resolverEmpresaYPermisos } from "./permisos.service";
import { esMiembroDelEquipo } from "./equipo.service";
import { emailInterno } from "../utils/emailInterno";
import { noEncontrado, ServiceError } from "../utils/errores";

export interface UsuarioNuevo {
  nmusuario: string;
  nombreCompleto: string;
  email?: string | null;
  dni?: string | null;
  telefono?: string | null;
  idrol: number;
  // Contraseña inicial: la fija quien da de alta y el usuario la cambia después.
  password: string;
}

// Permisos que tiene el actor en la empresa. Un superadmin no está limitado.
async function permisosDelActor(actor: Usuario, idempresa: number): Promise<Set<string> | "todos"> {
  if (actor.esSuperadmin) return "todos";
  const r = await resolverEmpresaYPermisos(actor.idusuario, idempresa);
  return r?.permisos ?? new Set();
}

// Anti-escalada: nadie puede dar (por rol o por excepción) un permiso que no tiene.
function exigirSubconjunto(actor: Set<string> | "todos", pedidos: Iterable<string>) {
  if (actor === "todos") return;
  const faltan = [...pedidos].filter((c) => !actor.has(c));
  if (faltan.length > 0) {
    throw new ServiceError(`No podés otorgar permisos que no tenés: ${faltan.join(", ")}`, 403);
  }
}

// El rol tiene que ser UNA COPIA DE ESA EMPRESA (nunca una plantilla ni un rol de otra).
async function rolDeEmpresa(idrol: number, idempresa: number) {
  const rol = await prisma.rol.findFirst({
    where: { idrol, idempresa, deletedAt: null },
    include: { rolPermisos: { where: { deletedAt: null }, include: { permiso: { select: { clave: true } } } } },
  });
  if (!rol) throw new ServiceError("El rol no existe en esta empresa", 400);
  return rol;
}

async function membresia(idempresa: number, idusuario: number) {
  const m = await prisma.usuarioEmpresa.findFirst({
    where: { idempresa, idusuario, deletedAt: null, usuario: { deletedAt: null } },
    include: { usuario: true, rol: true },
  });
  if (!m) throw noEncontrado("Usuario");
  return m;
}

// Un superadmin es de la plataforma: ningún admin de empresa lo ve ni lo toca.
// Tampoco toca a un miembro del equipo de Vetria: al equipo solo lo administra el superadmin.
async function exigirNoSuperadmin(actor: Usuario, objetivo: Usuario) {
  if (actor.esSuperadmin) return;
  if (objetivo.esSuperadmin || (await esMiembroDelEquipo(objetivo.idusuario))) throw noEncontrado("Usuario");
}

export async function crearUsuario(actor: Usuario, idempresa: number, input: UsuarioNuevo) {
  const rol = await rolDeEmpresa(input.idrol, idempresa);
  exigirSubconjunto(await permisosDelActor(actor, idempresa), rol.rolPermisos.map((rp) => rp.permiso.clave));

  if (!input.email && !input.dni) throw new ServiceError("Cargá el DNI o el email", 400);
  const email = input.email ? input.email.toLowerCase() : emailInterno(input.dni!);
  const existente = await prisma.usuario.findFirst({
    where: { OR: [{ email }, ...(input.dni ? [{ dni: input.dni }] : []), { nmusuario: input.nmusuario }] },
  });
  // Un admin de empresa no puede "adoptar" una cuenta que ya existe en otra
  // empresa por su email: eso le daría acceso a datos que no son suyos. Solo el
  // superadmin vincula una cuenta existente.
  if (existente && !actor.esSuperadmin) throw new ServiceError("Ya existe un usuario con ese email, DNI o nombre de usuario", 409);

  if (existente) {
    const ya = await prisma.usuarioEmpresa.findUnique({ where: { idusuario_idempresa: { idusuario: existente.idusuario, idempresa } } });
    if (ya && !ya.deletedAt) throw new ServiceError("El usuario ya pertenece a esta empresa", 409);
    return prisma.$transaction(async (tx) => {
      await tx.usuarioEmpresa.upsert({
        where: { idusuario_idempresa: { idusuario: existente.idusuario, idempresa } },
        update: { idrol: rol.idrol, deletedAt: null, congelado: false },
        create: { idusuario: existente.idusuario, idempresa, idrol: rol.idrol },
      });
      await registrarActividad(tx, actor, "ALTA", "Usuarios", existente.idusuario, {
        idempresa,
        entidadNombre: existente.nombreCompleto ?? existente.nmusuario,
        cambios: [{ campo: "vinculado_a_empresa", anterior: null, nuevo: idempresa }],
      });
      return { idusuario: existente.idusuario };
    });
  }

  // 1) cuenta de Auth, 2) fila en usuarios + membresía. Si falla la base se
  // borra la cuenta de Auth para no dejar una huérfana.
  const { data, error } = await supabaseAdmin().auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
  });
  if (error || !data.user) throw new ServiceError(`No se pudo crear la cuenta: ${error?.message ?? "error desconocido"}`, 400);

  try {
    return await prisma.$transaction(async (tx) => {
      const usuario = await tx.usuario.create({
        data: {
          authId: data.user.id,
          nmusuario: input.nmusuario,
          nombreCompleto: input.nombreCompleto,
          email,
          dni: input.dni || null,
          telefono: input.telefono || null,
        },
      });
      await tx.usuarioEmpresa.create({ data: { idusuario: usuario.idusuario, idempresa, idrol: rol.idrol } });
      await registrarActividad(tx, actor, "ALTA", "Usuarios", usuario.idusuario, {
        idempresa,
        entidadNombre: usuario.nombreCompleto ?? usuario.nmusuario,
        cambios: [
          { campo: "email", anterior: null, nuevo: usuario.email },
          { campo: "rol", anterior: null, nuevo: rol.nmrol },
        ],
      });
      return { idusuario: usuario.idusuario };
    });
  } catch (e) {
    await supabaseAdmin().auth.admin.deleteUser(data.user.id).catch(() => undefined);
    throw e;
  }
}

export interface UsuarioEdicion {
  nombreCompleto: string;
  telefono?: string | null;
  idrol: number;
}

export async function editarUsuario(actor: Usuario, idempresa: number, idusuario: number, input: UsuarioEdicion) {
  const m = await membresia(idempresa, idusuario);
  await exigirNoSuperadmin(actor, m.usuario);
  const rol = await rolDeEmpresa(input.idrol, idempresa);
  if (rol.idrol !== m.idrol) {
    exigirSubconjunto(await permisosDelActor(actor, idempresa), rol.rolPermisos.map((rp) => rp.permiso.clave));
  }
  if (actor.idusuario === idusuario && rol.idrol !== m.idrol && !actor.esSuperadmin) {
    throw new ServiceError("No podés cambiarte el rol a vos mismo", 403);
  }

  // Normalizado igual que lo que se escribe (vacío -> null): sin falsos cambios.
  const nuevo = { nombreCompleto: input.nombreCompleto, telefono: input.telefono || null };
  const cambios = [
    ...diffCampos(m.usuario as unknown as Record<string, unknown>, nuevo, ["nombreCompleto", "telefono"]),
    ...(rol.idrol !== m.idrol ? [{ campo: "rol", anterior: m.rol.nmrol, nuevo: rol.nmrol }] : []),
  ];

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({ where: { idusuario }, data: nuevo });
    // Cambiar de rol vuelve a seguir al rol en vivo (se descongela).
    if (rol.idrol !== m.idrol) {
      await tx.usuarioEmpresa.update({
        where: { idusuario_idempresa: { idusuario, idempresa } },
        data: { idrol: rol.idrol, congelado: false },
      });
      await tx.usuarioPermisoCongelado.deleteMany({ where: { idusuario, idempresa } });
    }
    if (cambios.length > 0) {
      await registrarActividad(tx, actor, "MODIFICACION", "Usuarios", idusuario, {
        idempresa,
        entidadNombre: input.nombreCompleto,
        cambios,
      });
    }
  });
  return { idusuario };
}

// Baja de la EMPRESA ACTIVA, no del sistema: el usuario puede pertenecer a otras
// empresas, así que solo se saca su membresía (y sus excepciones en esta empresa).
export async function quitarUsuarioDeEmpresa(actor: Usuario, idempresa: number, idusuario: number) {
  const m = await membresia(idempresa, idusuario);
  await exigirNoSuperadmin(actor, m.usuario);
  if (actor.idusuario === idusuario) throw new ServiceError("No podés quitarte a vos mismo de la empresa", 403);

  await prisma.$transaction(async (tx) => {
    const ahora = new Date();
    await tx.usuarioEmpresa.update({ where: { idusuario_idempresa: { idusuario, idempresa } }, data: { deletedAt: ahora } });
    await tx.usuarioEmpresaPermiso.updateMany({ where: { idusuario, idempresa, deletedAt: null }, data: { deletedAt: ahora } });
    await tx.usuarioPermisoCongelado.deleteMany({ where: { idusuario, idempresa } });
    await registrarActividad(tx, actor, "BAJA", "Usuarios", idusuario, {
      idempresa,
      entidadNombre: m.usuario.nombreCompleto ?? m.usuario.nmusuario,
    });
  });
}

// Activar o desactivar la CUENTA (global: afecta a todas sus empresas). Solo superadmin.
export async function cambiarEstadoCuenta(actor: Usuario, idusuario: number, activo: boolean) {
  if (!actor.esSuperadmin) throw new ServiceError("Solo un superadmin puede activar o desactivar una cuenta", 403);
  const u = await prisma.usuario.findFirst({ where: { idusuario, deletedAt: null } });
  if (!u) throw noEncontrado("Usuario");
  if (u.activo === activo) return;
  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({ where: { idusuario }, data: { activo } });
    await registrarActividad(tx, actor, "MODIFICACION", "Usuarios", idusuario, {
      entidadNombre: u.nombreCompleto ?? u.nmusuario,
      cambios: [{ campo: "activo", anterior: u.activo, nuevo: activo }],
    });
  });
}

// Excepción ALLOW/DENY de un usuario en la empresa activa; tipo null la quita.
// DENY siempre gana sobre el rol; ALLOW exige que el actor tenga ese permiso.
export async function fijarExcepcionPermiso(
  actor: Usuario,
  idempresa: number,
  idusuario: number,
  clave: string,
  tipo: TipoPermisoOverride | null
) {
  const m = await membresia(idempresa, idusuario);
  await exigirNoSuperadmin(actor, m.usuario);
  // Nadie (salvo el superadmin) se cambia a sí mismo los permisos: ni por la puerta de atrás.
  if (actor.idusuario === idusuario && !actor.esSuperadmin) throw new ServiceError("No podés cambiarte tus propios permisos", 403);
  const permiso = await prisma.permiso.findFirst({ where: { clave, deletedAt: null } });
  if (!permiso) throw new ServiceError("Permiso inexistente", 400);
  if (tipo === "ALLOW") exigirSubconjunto(await permisosDelActor(actor, idempresa), [clave]);

  const previa = await prisma.usuarioEmpresaPermiso.findUnique({
    where: { idusuario_idempresa_idpermiso: { idusuario, idempresa, idpermiso: permiso.idpermiso } },
  });
  const anterior = previa && !previa.deletedAt ? previa.tipo : null;
  if (anterior === tipo) return;

  await prisma.$transaction(async (tx) => {
    const clavePk = { idusuario_idempresa_idpermiso: { idusuario, idempresa, idpermiso: permiso.idpermiso } };
    if (tipo === null) {
      await tx.usuarioEmpresaPermiso.update({ where: clavePk, data: { deletedAt: new Date() } });
    } else {
      await tx.usuarioEmpresaPermiso.upsert({
        where: clavePk,
        update: { tipo, deletedAt: null },
        create: { idusuario, idempresa, idpermiso: permiso.idpermiso, tipo },
      });
    }
    await registrarActividad(tx, actor, "MODIFICACION", "Usuarios", idusuario, {
      idempresa,
      entidadNombre: m.usuario.nombreCompleto ?? m.usuario.nmusuario,
      cambios: [{ campo: `permiso:${clave}`, anterior, nuevo: tipo }],
    });
  });
}

export async function listarExcepciones(idempresa: number, idusuario: number) {
  await membresia(idempresa, idusuario);
  const filas = await prisma.usuarioEmpresaPermiso.findMany({
    where: { idempresa, idusuario, deletedAt: null },
    include: { permiso: { select: { clave: true } } },
  });
  return filas.map((f) => ({ clave: f.permiso.clave, tipo: f.tipo }));
}
