import { prisma } from "./prisma";
import { supabaseAdmin, supabaseAuth } from "./supabase";
import type { Usuario } from "@prisma/client";
import { resolverPermisosDeEmpresas, resolverPermisosDeGrupos } from "./permisos.service";
import { modulosActivosDeEmpresas } from "./modulos.service";
import { perfilDeEquipo } from "./equipo.service";
import { normalizarDni } from "../validators/comunes";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { esEmpresaInterna } from "./plataforma";
import { ServiceError } from "../utils/errores";
import { emailInterno, esEmailInterno } from "../utils/emailInterno";

export class AuthError extends Error {
  constructor(
    message: string,
    public statusCode = 401
  ) {
    super(message);
  }
}

// El campo acepta DNI o email. Se resuelve el email real ANTES de llamar a
// Supabase (que solo conoce email). Mismo mensaje genérico si el identificador
// no existe o si la contraseña es incorrecta: no revela cuál de las dos falló.
export async function login(identificador: string, password: string) {
  const esEmail = identificador.includes("@");
  // El DNI se acepta con o sin puntos ("12.345.678"): se guarda solo con dígitos.
  const porIdentificador = await prisma.usuario.findFirst({
    where: esEmail ? { email: identificador.toLowerCase() } : { dni: normalizarDni(identificador) },
  });
  if (!porIdentificador || porIdentificador.deletedAt) throw new AuthError("Usuario o contraseña incorrectos", 401);

  const { data, error } = await supabaseAuth().auth.signInWithPassword({ email: porIdentificador.email, password });
  if (error || !data.session || !data.user) throw new AuthError("Usuario o contraseña incorrectos", 401);

  // Casi siempre es la misma fila que ya se leyó: no se vuelve a pedir.
  const usuario =
    porIdentificador.authId === data.user.id ? porIdentificador : await prisma.usuario.findUnique({ where: { authId: data.user.id } });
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

// "local" cierra solo ESTA sesión; "global" las de todos los dispositivos del usuario.
export async function logout(accessToken: string | undefined, alcance: "local" | "global" = "local") {
  if (accessToken) {
    await supabaseAdmin().auth.admin.signOut(accessToken, alcance).catch(() => undefined);
  }
}

interface FilaAcceso {
  de_grupo: boolean;
  idgrupo: number;
  nmgrupo: string;
  idrol: number;
  nmrol: string;
  idempresa: number | null; // null: grupo todavía sin empresas
  nmempresa: string;
  logo_url: string | null;
  activa: boolean;
  modalidad: "TERCERIZADA" | "AUTOGESTION" | null;
  via: "membresia" | "cartera";
}

// Membresías del usuario (por grupo y directas) con sus empresas, en una consulta.
// Las directas vienen al final.
function cargarAccesos(idusuario: number) {
  return prisma.$queryRaw<FilaAcceso[]>`
    SELECT * FROM (
      SELECT TRUE AS de_grupo, ug.idgrupo, g.nmgrupo, r.idrol, r.nmrol, e.idempresa, e.nmempresa, e.logo_url, e.activa, e.modalidad::text AS modalidad, 'membresia' AS via
      FROM usuario_grupo ug
      JOIN empresas_grupos g ON g.idgrupo = ug.idgrupo
      JOIN roles r ON r.idrol = ug.idrol
      LEFT JOIN empresas e ON e.idgrupo = ug.idgrupo AND e.deleted_at IS NULL
      WHERE ug.idusuario = ${idusuario} AND ug.deleted_at IS NULL
      UNION ALL
      SELECT FALSE, e.idgrupo, g.nmgrupo, r.idrol, r.nmrol, e.idempresa, e.nmempresa, e.logo_url, e.activa, e.modalidad::text, 'membresia'
      FROM usuario_empresa ue
      JOIN empresas e ON e.idempresa = ue.idempresa AND e.deleted_at IS NULL
      JOIN empresas_grupos g ON g.idgrupo = e.idgrupo
      JOIN roles r ON r.idrol = ue.idrol
      WHERE ue.idusuario = ${idusuario} AND ue.deleted_at IS NULL
      UNION ALL
      SELECT FALSE, e.idgrupo, g.nmgrupo, r.idrol, r.nmrol, e.idempresa, e.nmempresa, e.logo_url, e.activa, e.modalidad::text, 'cartera'
      FROM equipo_miembros em
      JOIN roles r ON r.idrol = em.idrol AND r.deleted_at IS NULL
      JOIN empresas e ON e.deleted_at IS NULL AND (
        em.alcance_empresas = 'TODAS_LECTURA' OR EXISTS (
          SELECT 1 FROM equipo_cartera c
          WHERE c.idusuario = em.idusuario AND c.deleted_at IS NULL AND (c.idempresa = e.idempresa OR c.idgrupo = e.idgrupo)
        )
      )
      JOIN empresas_grupos g ON g.idgrupo = e.idgrupo
      WHERE em.idusuario = ${idusuario} AND em.deleted_at IS NULL
    ) t
    ORDER BY de_grupo DESC, CASE WHEN de_grupo THEN idgrupo END, CASE WHEN via = 'cartera' THEN 0 ELSE 1 END, idempresa
  `;
}

// Forma que consume el frontend: empresas accesibles (directas ∪ heredadas de
// grupo, la directa gana), con el set de permisos y los módulos activos de cada
// una, resueltos con el mismo código que usa el backend para autorizar. La
// cantidad de consultas no depende de cuántas empresas tenga el usuario.
export async function serializeUsuario(usuario: Usuario) {
  const filas = await cargarAccesos(usuario.idusuario);

  const empresas = new Map<number, { idempresa: number; nmempresa: string; idrol: number; nmrol: string; nmgrupo: string | null; logoUrl: string | null; activa: boolean; modalidad: "TERCERIZADA" | "AUTOGESTION" }>();
  const grupos = new Map<number, { idgrupo: number; nmgrupo: string; idrol: number; nmrol: string }>();
  for (const f of filas) {
    if (f.de_grupo) grupos.set(f.idgrupo, { idgrupo: f.idgrupo, nmgrupo: f.nmgrupo, idrol: f.idrol, nmrol: f.nmrol });
    if (f.idempresa === null) continue;
    // La cartera del equipo nunca pisa una membresía real (que viene antes o después, y gana).
    if (f.via === "cartera" && empresas.has(f.idempresa)) continue;
    empresas.set(f.idempresa, { idempresa: f.idempresa, nmempresa: f.nmempresa, idrol: f.idrol, nmrol: f.nmrol, nmgrupo: f.nmgrupo, logoUrl: f.logo_url, activa: f.activa, modalidad: f.modalidad ?? "AUTOGESTION" });
  }

  const ids = [...empresas.keys()];
  const [resueltos, modulos, permisosGrupo, equipo] = await Promise.all([
    resolverPermisosDeEmpresas(usuario.idusuario, ids),
    modulosActivosDeEmpresas(ids),
    grupos.size > 0 ? resolverPermisosDeGrupos(usuario.idusuario) : Promise.resolve(new Map<number, Set<string>>()),
    usuario.esSuperadmin ? Promise.resolve(null) : perfilDeEquipo(usuario.idusuario),
  ]);

  return {
    idusuario: usuario.idusuario,
    nombreCompleto: usuario.nombreCompleto,
    nmusuario: usuario.nmusuario,
    email: usuario.email,
    dni: usuario.dni,
    telefono: usuario.telefono,
    fotoUrl: usuario.fotoUrl,
    esSuperadmin: usuario.esSuperadmin,
    empresas: [...empresas.values()].map((e) => {
      const r = resueltos.get(e.idempresa);
      // Del equipo de Vetria por cartera: módulos = los de la empresa ∩ los del miembro.
      const modulosEmpresa = [...modulos.get(e.idempresa)!].filter((c) => !r?.equipo || r.equipo.modulosPermitidos.has(c));
      return {
        ...e,
        // Empresa «de la casa» de Vetria (no es un cliente): el frontend la separa de las empresas cliente.
        interna: esEmpresaInterna(e),
        // 'membresia': es miembro de la empresa. 'equipo': entra por su cartera (equipo de Vetria).
        acceso: r?.equipo ? ("equipo" as const) : ("membresia" as const),
        // En una empresa en autogestión el equipo solo mira.
        soloLectura: r?.equipo?.soloLectura ?? false,
        // true: la empresa NO está en su cartera y la mira por el alcance «todas en solo lectura».
        fueraDeCartera: r?.equipo?.fueraDeCartera ?? false,
        permisos: [...(r?.permisos ?? [])].sort(),
        modulos: modulosEmpresa.sort(),
      };
    }),
    // Solo para miembros del equipo de Vetria (null si no lo es, o si es superadmin, que ve todo).
    equipo,
    // `permisos` del grupo: lo que puede hacer sobre la cuenta (p. ej. `empresas.crear` / `empresas.editar`
    // para mostrar el alta y la edición de empresas). No son permisos dentro de una empresa.
    grupos: [...grupos.values()].map((g) => ({ ...g, permisos: [...(permisosGrupo.get(g.idgrupo) ?? [])].sort() })),
  };
}

export interface PerfilEdicion {
  nombreCompleto: string;
  // Vacío = no cambia el email (una cuenta solo-DNI queda con su email interno, que sigue al DNI).
  email?: string | null;
  dni: string;
  telefono?: string | null;
  fotoUrl?: string | null;
}

// Cada usuario edita SOLO sus datos básicos. No toca esSuperadmin, activo, roles
// ni permisos: el input es una lista cerrada de campos. El email vive también
// en Supabase Auth, así que se cambia allá primero y, si la base falla, se revierte.
export async function editarPerfil(actor: Usuario, input: PerfilEdicion) {
  if (!actor.authId) throw new ServiceError("Tu cuenta no está vinculada a Auth", 409);
  const email = input.email
    ? input.email.toLowerCase()
    : esEmailInterno(actor.email)
      ? emailInterno(input.dni)
      : actor.email;
  const choque = await prisma.usuario.findFirst({
    where: { idusuario: { not: actor.idusuario }, OR: [{ email }, { dni: input.dni }] },
    select: { email: true },
  });
  if (choque) {
    // Mismo mensaje para ambos casos: no se confirma qué dato de otra persona existe.
    throw new ServiceError("Ya existe otra cuenta con ese email o DNI", 409);
  }

  const nuevo = {
    nombreCompleto: input.nombreCompleto,
    email,
    dni: input.dni,
    telefono: input.telefono || null,
    fotoUrl: input.fotoUrl === undefined ? actor.fotoUrl : input.fotoUrl || null,
  };
  const cambios = diffCampos(actor as unknown as Record<string, unknown>, nuevo, ["nombreCompleto", "email", "dni", "telefono", "fotoUrl"]);
  if (cambios.length === 0) return actor;

  const cambiaEmail = email !== actor.email;
  if (cambiaEmail) {
    const { error } = await supabaseAdmin().auth.admin.updateUserById(actor.authId, { email, email_confirm: true });
    if (error) throw new ServiceError(`No se pudo cambiar el email: ${error.message}`, 400);
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const u = await tx.usuario.update({ where: { idusuario: actor.idusuario }, data: nuevo });
      await registrarActividad(tx, actor, "MODIFICACION", "Usuarios", actor.idusuario, {
        entidadNombre: u.nombreCompleto ?? u.nmusuario,
        cambios,
      });
      return u;
    });
  } catch (e) {
    if (cambiaEmail) await supabaseAdmin().auth.admin.updateUserById(actor.authId, { email: actor.email, email_confirm: true }).catch(() => undefined);
    throw e;
  }
}

// Pide la contraseña actual (se comprueba contra Auth) antes de fijar la nueva.
// La auditoría deja constancia del cambio, nunca de las contraseñas.
export async function cambiarPassword(actor: Usuario, actual: string, nueva: string) {
  if (!actor.authId) throw new ServiceError("Tu cuenta no está vinculada a Auth", 409);
  const { error: errActual } = await supabaseAuth().auth.signInWithPassword({ email: actor.email, password: actual });
  if (errActual) throw new ServiceError("La contraseña actual es incorrecta", 400);
  if (actual === nueva) throw new ServiceError("La contraseña nueva tiene que ser distinta de la actual", 400);
  const { error } = await supabaseAdmin().auth.admin.updateUserById(actor.authId, { password: nueva });
  if (error) throw new ServiceError(`No se pudo cambiar la contraseña: ${error.message}`, 400);
  await registrarActividad(prisma, actor, "MODIFICACION", "Usuarios", actor.idusuario, {
    entidadNombre: actor.nombreCompleto ?? actor.nmusuario,
    cambios: [{ campo: "contraseña", anterior: null, nuevo: "(cambiada)" }],
  });
}
