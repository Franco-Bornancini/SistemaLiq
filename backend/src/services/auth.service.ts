import { prisma } from "./prisma";
import { supabaseAdmin, supabaseAuth } from "./supabase";
import { resolvePermisosParaEmpresa } from "./permisos.service";
import { modulosActivosDeEmpresa } from "./modulos.service";

export class AuthError extends Error {
  constructor(
    message: string,
    public statusCode = 401
  ) {
    super(message);
  }
}

const includeAccesos = {
  usuarioEmpresas: {
    where: { deletedAt: null, empresa: { deletedAt: null } },
    include: { empresa: { include: { grupo: true } }, rol: true },
  },
  usuarioGrupos: {
    where: { deletedAt: null },
    include: { rol: true, grupo: { include: { empresas: { where: { deletedAt: null } } } } },
  },
} as const;

// El campo acepta DNI o email. Se resuelve el email real ANTES de llamar a
// Supabase (que solo conoce email). Mismo mensaje genérico si el identificador
// no existe o si la contraseña es incorrecta: no revela cuál de las dos falló.
export async function login(identificador: string, password: string) {
  const esEmail = identificador.includes("@");
  const porIdentificador = await prisma.usuario.findFirst({
    where: esEmail ? { email: identificador.toLowerCase() } : { dni: identificador },
  });
  if (!porIdentificador || porIdentificador.deletedAt) throw new AuthError("Usuario o contraseña incorrectos", 401);

  const { data, error } = await supabaseAuth().auth.signInWithPassword({ email: porIdentificador.email, password });
  if (error || !data.session || !data.user) throw new AuthError("Usuario o contraseña incorrectos", 401);

  const usuario = await prisma.usuario.findUnique({ where: { authId: data.user.id }, include: includeAccesos });
  if (!usuario || usuario.deletedAt) throw new AuthError("Este usuario no está habilitado en VETRIA", 401);
  if (!usuario.activo) throw new AuthError("Tu usuario está desactivado. Contactá a un administrador.", 403);

  await prisma.usuario.update({ where: { idusuario: usuario.idusuario }, data: { lastSignInAt: new Date() } });
  return { session: data.session, usuario };
}

export async function refresh(refreshToken: string) {
  const { data, error } = await supabaseAuth().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) throw new AuthError("Sesión expirada, iniciá sesión de nuevo", 401);
  return data.session;
}

export async function logout(accessToken: string | undefined) {
  if (accessToken) {
    await supabaseAdmin().auth.admin.signOut(accessToken, "global").catch(() => undefined);
  }
}

export async function cargarUsuarioConAccesos(idusuario: number) {
  return prisma.usuario.findUnique({ where: { idusuario }, include: includeAccesos });
}

// Forma que consume el frontend: empresas accesibles (directas ∪ heredadas de
// grupo, la directa gana), con el set de permisos y los módulos activos de cada
// una, resueltos con el mismo código que usa el backend para autorizar.
export async function serializeUsuario(usuario: NonNullable<Awaited<ReturnType<typeof cargarUsuarioConAccesos>>>) {
  const empresas = new Map<number, { idempresa: number; nmempresa: string; idrol: number; nmrol: string; nmgrupo: string | null; logoUrl: string | null; activa: boolean }>();

  for (const ug of usuario.usuarioGrupos) {
    for (const e of ug.grupo.empresas) {
      empresas.set(e.idempresa, { idempresa: e.idempresa, nmempresa: e.nmempresa, idrol: ug.rol.idrol, nmrol: ug.rol.nmrol, nmgrupo: ug.grupo.nmgrupo, logoUrl: e.logoUrl, activa: e.activa });
    }
  }
  for (const ue of usuario.usuarioEmpresas) {
    empresas.set(ue.empresa.idempresa, { idempresa: ue.empresa.idempresa, nmempresa: ue.empresa.nmempresa, idrol: ue.rol.idrol, nmrol: ue.rol.nmrol, nmgrupo: ue.empresa.grupo.nmgrupo, logoUrl: ue.empresa.logoUrl, activa: ue.empresa.activa });
  }

  const empresasResueltas = await Promise.all(
    [...empresas.values()].map(async (e) => ({
      ...e,
      permisos: [...(await resolvePermisosParaEmpresa(usuario.idusuario, e.idempresa))].sort(),
      modulos: [...(await modulosActivosDeEmpresa(e.idempresa))].sort(),
    }))
  );

  return {
    idusuario: usuario.idusuario,
    nombreCompleto: usuario.nombreCompleto,
    nmusuario: usuario.nmusuario,
    email: usuario.email,
    dni: usuario.dni,
    telefono: usuario.telefono,
    fotoUrl: usuario.fotoUrl,
    esSuperadmin: usuario.esSuperadmin,
    empresas: empresasResueltas,
    grupos: usuario.usuarioGrupos.map((ug) => ({ idgrupo: ug.idgrupo, nmgrupo: ug.grupo.nmgrupo, idrol: ug.rol.idrol, nmrol: ug.rol.nmrol })),
  };
}
