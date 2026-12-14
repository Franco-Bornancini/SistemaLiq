import type { ModalidadEmpresa, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { supabaseAdmin } from "./supabase";
import { registrarActividad } from "./auditoria.service";
import { recortarParaSoporte, recortarPorModulos } from "./modulosPermisos";
import { emailInterno } from "../utils/emailInterno";
import { noEncontrado, ServiceError } from "../utils/errores";

// Rama 1 (equipo de Vetria): miembros, cartera y módulos por miembro. Ver docs/modelo-dos-ramas.md.

export const ID_ROL_EQUIPO = 7; // plantilla "Equipo de Vetria"

export interface AccesoEquipo {
  idrol: number;
  activa: boolean;
  modalidad: ModalidadEmpresa;
  // Permisos efectivos: los del rol, recortados por modalidad y por los módulos del miembro.
  permisos: Set<string>;
  // Módulos que el superadmin le dio al miembro (se cruzan con los de la empresa al usarlos).
  modulosPermitidos: Set<string>;
  // true si en esta empresa solo puede mirar (autogestión).
  soloLectura: boolean;
}

type Db = Pick<typeof prisma, "$queryRaw">;

// Acceso del miembro a VARIAS empresas por su cartera, con una sola consulta. Las empresas fuera de la cartera
// (o dadas de baja) no aparecen. Devuelve un Map vacío si el usuario no es del equipo.
export async function resolverAccesoEquipo(idusuario: number, idempresas: number[], db: Db = prisma): Promise<Map<number, AccesoEquipo>> {
  if (idempresas.length === 0) return new Map();
  const filas = await db.$queryRaw<{ idempresa: number; activa: boolean; modalidad: ModalidadEmpresa; idrol: number; permisos: string[]; modulos: string[] }[]>`
    SELECT e.idempresa, e.activa, e.modalidad::text AS modalidad, em.idrol,
      ARRAY(
        SELECT p.clave FROM rol_permisos rp
        JOIN permisos p ON p.idpermiso = rp.idpermiso AND p.deleted_at IS NULL
        WHERE rp.idrol = em.idrol AND rp.deleted_at IS NULL
      ) AS permisos,
      ARRAY(
        SELECT m.codigo FROM equipo_modulos x
        JOIN modulos m ON m.idmodulo = x.idmodulo AND m.deleted_at IS NULL
        WHERE x.idusuario = em.idusuario AND x.deleted_at IS NULL
      ) AS modulos
    FROM equipo_miembros em
    JOIN roles r ON r.idrol = em.idrol AND r.deleted_at IS NULL
    JOIN empresas e ON e.deleted_at IS NULL AND e.idempresa = ANY(${idempresas}::bigint[])
    WHERE em.idusuario = ${idusuario} AND em.deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM equipo_cartera c
        WHERE c.idusuario = em.idusuario AND c.deleted_at IS NULL AND (c.idempresa = e.idempresa OR c.idgrupo = e.idgrupo)
      )
  `;
  const acceso = new Map<number, AccesoEquipo>();
  for (const f of filas) {
    const modulosPermitidos = new Set(f.modulos);
    const soloLectura = f.modalidad === "AUTOGESTION";
    const base = soloLectura ? recortarParaSoporte(f.permisos) : new Set(f.permisos);
    acceso.set(f.idempresa, {
      idrol: f.idrol,
      activa: f.activa,
      modalidad: f.modalidad,
      permisos: recortarPorModulos(base, modulosPermitidos),
      modulosPermitidos,
      soloLectura,
    });
  }
  return acceso;
}

export interface PerfilEquipo {
  idrol: number;
  nmrol: string;
  puedeGestionarEmpresas: boolean;
  puedeGestionarGrupos: boolean;
  modulos: string[];
  cartera: {
    grupos: Array<{ idgrupo: number; nmgrupo: string }>;
    empresas: Array<{ idempresa: number; nmempresa: string; idgrupo: number }>;
  };
}

// Configuración de un miembro del equipo (null si no lo es). Los superadmin no son "miembros": ven todo.
export async function perfilDeEquipo(idusuario: number): Promise<PerfilEquipo | null> {
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, include: { rol: true } });
  if (!m) return null;
  const [modulos, cartera] = await Promise.all([
    prisma.equipoModulo.findMany({ where: { idusuario, deletedAt: null, modulo: { deletedAt: null } }, include: { modulo: true } }),
    prisma.equipoCartera.findMany({
      where: { idusuario, deletedAt: null },
      include: { grupo: { select: { idgrupo: true, nmgrupo: true, deletedAt: true } }, empresa: { select: { idempresa: true, nmempresa: true, idgrupo: true, deletedAt: true } } },
    }),
  ]);
  return {
    idrol: m.idrol,
    nmrol: m.rol.nmrol,
    puedeGestionarEmpresas: m.puedeGestionarEmpresas,
    puedeGestionarGrupos: m.puedeGestionarGrupos,
    modulos: modulos.map((x) => x.modulo.codigo).sort(),
    cartera: {
      grupos: cartera.filter((c) => c.grupo && !c.grupo.deletedAt).map((c) => ({ idgrupo: c.grupo!.idgrupo, nmgrupo: c.grupo!.nmgrupo })).sort((a, b) => a.idgrupo - b.idgrupo),
      empresas: cartera.filter((c) => c.empresa && !c.empresa.deletedAt).map((c) => ({ idempresa: c.empresa!.idempresa, nmempresa: c.empresa!.nmempresa, idgrupo: c.empresa!.idgrupo })).sort((a, b) => a.idempresa - b.idempresa),
    },
  };
}

// Ids de los grupos donde el miembro tiene una fila de GRUPO (no solo empresas sueltas).
export async function gruposDeCartera(idusuario: number): Promise<Set<number>> {
  const filas = await prisma.equipoCartera.findMany({
    where: { idusuario, deletedAt: null, idgrupo: { not: null }, grupo: { deletedAt: null }, usuario: { equipoMiembro: { is: { deletedAt: null } } } },
    select: { idgrupo: true },
  });
  return new Set(filas.map((f) => f.idgrupo!));
}

// Todos los grupos que toca su cartera (por fila de grupo o porque tiene una empresa suelta de ese grupo).
export async function gruposVisiblesDeCartera(idusuario: number): Promise<number[]> {
  const filas = await prisma.equipoCartera.findMany({
    where: { idusuario, deletedAt: null, usuario: { equipoMiembro: { is: { deletedAt: null } } } },
    select: { idgrupo: true, empresa: { select: { idgrupo: true, deletedAt: true } } },
  });
  const ids = new Set<number>();
  for (const f of filas) {
    if (f.idgrupo) ids.add(f.idgrupo);
    else if (f.empresa && !f.empresa.deletedAt) ids.add(f.empresa.idgrupo);
  }
  return [...ids];
}

// Lo que un miembro puede hacer a nivel plataforma (alta y edición de empresas y grupos).
export async function permisosDeAltaDelEquipo(idusuario: number) {
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null } });
  return m ? { puedeGestionarEmpresas: m.puedeGestionarEmpresas, puedeGestionarGrupos: m.puedeGestionarGrupos } : null;
}

export async function modulosDeMiembro(idusuario: number): Promise<Set<string>> {
  const filas = await prisma.equipoModulo.findMany({ where: { idusuario, deletedAt: null, modulo: { deletedAt: null } }, include: { modulo: { select: { codigo: true } } } });
  return new Set(filas.map((f) => f.modulo.codigo));
}

// Agrega un grupo (o una empresa) a la cartera de un miembro: lo usa el alta de grupos y empresas.
export async function agregarACartera(
  tx: Pick<typeof prisma, "equipoCartera">,
  idusuario: number,
  destino: { idgrupo: number } | { idempresa: number }
) {
  const donde = "idgrupo" in destino ? { idgrupo: destino.idgrupo } : { idempresa: destino.idempresa };
  const previa = await tx.equipoCartera.findFirst({ where: { idusuario, ...donde } });
  if (previa) {
    if (previa.deletedAt) await tx.equipoCartera.update({ where: { idequipocartera: previa.idequipocartera }, data: { deletedAt: null } });
    return;
  }
  await tx.equipoCartera.create({ data: { idusuario, ...donde } });
}

// ---------------------------------------------------------------------------
// Administración del equipo (solo superadmin)
// ---------------------------------------------------------------------------

export interface ConfigMiembro {
  idrol?: number;
  modulos: string[];
  cartera: { grupos: number[]; empresas: number[] };
  puedeGestionarEmpresas?: boolean;
  puedeGestionarGrupos?: boolean;
}

export interface MiembroNuevo extends ConfigMiembro {
  nmusuario: string;
  nombreCompleto: string;
  email?: string | null;
  dni?: string | null;
  telefono?: string | null;
  password: string;
}

export async function listarEquipo() {
  const miembros = await prisma.equipoMiembro.findMany({ where: { deletedAt: null, usuario: { deletedAt: null } }, include: { usuario: true }, orderBy: { idusuario: "asc" } });
  const perfiles = await Promise.all(miembros.map((m) => perfilDeEquipo(m.idusuario)));
  return miembros.map((m, i) => ({
    idusuario: m.idusuario,
    nmusuario: m.usuario.nmusuario,
    nombreCompleto: m.usuario.nombreCompleto,
    email: m.usuario.email,
    activo: m.usuario.activo,
    ultimoIngreso: m.usuario.lastSignInAt,
    ...perfiles[i]!,
  }));
}

export async function obtenerMiembro(idusuario: number) {
  const fila = (await listarEquipo()).find((m) => m.idusuario === idusuario);
  if (!fila) throw noEncontrado("Miembro del equipo");
  return fila;
}

async function validarConfig(config: ConfigMiembro) {
  const idrol = config.idrol ?? ID_ROL_EQUIPO;
  const rol = await prisma.rol.findFirst({ where: { idrol, idempresa: null, ambito: "EQUIPO", deletedAt: null } });
  if (!rol) throw new ServiceError("El rol tiene que ser una plantilla del equipo de Vetria", 400);

  const codigos = [...new Set(config.modulos)];
  const modulos = await prisma.modulo.findMany({ where: { codigo: { in: codigos }, deletedAt: null } });
  if (modulos.length !== codigos.length) throw new ServiceError("Hay módulos inexistentes en la lista", 400);

  const grupos = [...new Set(config.cartera.grupos)];
  const empresas = [...new Set(config.cartera.empresas)];
  const gruposDb = await prisma.empresaGrupo.findMany({ where: { idgrupo: { in: grupos }, deletedAt: null }, select: { idgrupo: true } });
  if (gruposDb.length !== grupos.length) throw new ServiceError("Hay grupos inexistentes en la cartera", 400);
  const empresasDb = await prisma.empresa.findMany({ where: { idempresa: { in: empresas }, deletedAt: null }, select: { idempresa: true } });
  if (empresasDb.length !== empresas.length) throw new ServiceError("Hay empresas inexistentes en la cartera", 400);
  return { rol, modulos, grupos, empresas };
}

// Reemplaza el conjunto: lo que está en la lista queda activo, lo demás se da de baja (baja lógica).
async function aplicarConfig(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  actor: Usuario,
  idusuario: number,
  nombre: string,
  config: ConfigMiembro,
  v: Awaited<ReturnType<typeof validarConfig>>,
  alta: boolean
) {
  const antes = alta ? null : await perfilDeEquipo(idusuario);
  const ahora = new Date();
  const datos = {
    idrol: v.rol.idrol,
    puedeGestionarEmpresas: config.puedeGestionarEmpresas ?? antes?.puedeGestionarEmpresas ?? false,
    puedeGestionarGrupos: config.puedeGestionarGrupos ?? antes?.puedeGestionarGrupos ?? false,
    deletedAt: null,
  };
  await tx.equipoMiembro.upsert({ where: { idusuario }, update: datos, create: { idusuario, ...datos } });

  // Módulos
  const idsModulos = new Set(v.modulos.map((m) => m.idmodulo));
  const previosM = await tx.equipoModulo.findMany({ where: { idusuario } });
  await tx.equipoModulo.updateMany({ where: { idusuario, deletedAt: null, idmodulo: { notIn: [...idsModulos] } }, data: { deletedAt: ahora } });
  for (const idmodulo of idsModulos) {
    if (previosM.some((p) => p.idmodulo === idmodulo)) await tx.equipoModulo.update({ where: { idusuario_idmodulo: { idusuario, idmodulo } }, data: { deletedAt: null } });
    else await tx.equipoModulo.create({ data: { idusuario, idmodulo } });
  }

  // Cartera
  const previas = await tx.equipoCartera.findMany({ where: { idusuario } });
  await tx.equipoCartera.updateMany({
    where: { idusuario, deletedAt: null, OR: [{ idgrupo: { not: null, notIn: v.grupos } }, { idempresa: { not: null, notIn: v.empresas } }] },
    data: { deletedAt: ahora },
  });
  for (const idgrupo of v.grupos) {
    const p = previas.find((x) => x.idgrupo === idgrupo);
    if (p) await tx.equipoCartera.update({ where: { idequipocartera: p.idequipocartera }, data: { deletedAt: null } });
    else await tx.equipoCartera.create({ data: { idusuario, idgrupo } });
  }
  for (const idempresa of v.empresas) {
    const p = previas.find((x) => x.idempresa === idempresa);
    if (p) await tx.equipoCartera.update({ where: { idequipocartera: p.idequipocartera }, data: { deletedAt: null } });
    else await tx.equipoCartera.create({ data: { idusuario, idempresa } });
  }

  const cambios = [
    { campo: "rol", anterior: antes?.nmrol ?? null, nuevo: v.rol.nmrol },
    { campo: "modulos", anterior: antes?.modulos ?? [], nuevo: v.modulos.map((m) => m.codigo).sort() },
    { campo: "cartera", anterior: antes ? { grupos: antes.cartera.grupos.map((g) => g.idgrupo), empresas: antes.cartera.empresas.map((e) => e.idempresa) } : null, nuevo: { grupos: [...v.grupos].sort((a, b) => a - b), empresas: [...v.empresas].sort((a, b) => a - b) } },
    { campo: "puedeGestionarEmpresas", anterior: antes?.puedeGestionarEmpresas ?? null, nuevo: datos.puedeGestionarEmpresas },
    { campo: "puedeGestionarGrupos", anterior: antes?.puedeGestionarGrupos ?? null, nuevo: datos.puedeGestionarGrupos },
  ];
  await registrarActividad(tx, actor, alta ? "ALTA" : "MODIFICACION", "Equipo", idusuario, { entidadNombre: nombre, cambios });
}

// Alta de la cuenta (Auth + usuario) como miembro del equipo. Si el email ya existe como usuario común
// no se toca su cuenta: solo se lo suma al equipo.
export async function crearMiembro(actor: Usuario, input: MiembroNuevo) {
  const v = await validarConfig(input);
  if (!input.email && !input.dni) throw new ServiceError("Cargá el DNI o el email", 400);
  const email = input.email ? input.email.toLowerCase() : emailInterno(input.dni!);
  const existente = await prisma.usuario.findFirst({ where: { OR: [{ email }, { nmusuario: input.nmusuario }, ...(input.dni ? [{ dni: input.dni }] : [])], deletedAt: null } });
  if (existente) {
    if (existente.esSuperadmin) throw new ServiceError("Un superadmin ya ve todo: no hace falta sumarlo al equipo", 400);
    if (await prisma.equipoMiembro.findFirst({ where: { idusuario: existente.idusuario, deletedAt: null } })) throw new ServiceError("Ya es del equipo: usá PUT /equipo/:idusuario", 409);
    if (existente.email !== email) throw new ServiceError("Ya existe un usuario con ese nombre de usuario o DNI", 409);
    await prisma.$transaction((tx) => aplicarConfig(tx, actor, existente.idusuario, existente.nombreCompleto ?? existente.nmusuario, input, v, true));
    return obtenerMiembro(existente.idusuario);
  }

  const { data, error } = await supabaseAdmin().auth.admin.createUser({ email, password: input.password, email_confirm: true });
  if (error || !data.user) throw new ServiceError(`No se pudo crear la cuenta: ${error?.message ?? "error desconocido"}`, 400);
  try {
    const idusuario = await prisma.$transaction(async (tx) => {
      const u = await tx.usuario.create({
        data: { authId: data.user.id, nmusuario: input.nmusuario, nombreCompleto: input.nombreCompleto, email, dni: input.dni || null, telefono: input.telefono || null },
      });
      await aplicarConfig(tx, actor, u.idusuario, u.nombreCompleto ?? u.nmusuario, input, v, true);
      return u.idusuario;
    });
    return await obtenerMiembro(idusuario);
  } catch (e) {
    await supabaseAdmin().auth.admin.deleteUser(data.user.id).catch(() => undefined);
    throw e;
  }
}

export async function configurarMiembro(actor: Usuario, idusuario: number, config: ConfigMiembro) {
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, include: { usuario: true } });
  if (!m) throw noEncontrado("Miembro del equipo");
  const v = await validarConfig(config);
  await prisma.$transaction((tx) => aplicarConfig(tx, actor, idusuario, m.usuario.nombreCompleto ?? m.usuario.nmusuario, config, v, false));
  return obtenerMiembro(idusuario);
}

// Lo saca del equipo (no borra el usuario ni su cuenta). Pierde cartera y módulos.
export async function quitarMiembro(actor: Usuario, idusuario: number) {
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, include: { usuario: true } });
  if (!m) throw noEncontrado("Miembro del equipo");
  const ahora = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.equipoMiembro.update({ where: { idusuario }, data: { deletedAt: ahora } });
    await tx.equipoModulo.updateMany({ where: { idusuario, deletedAt: null }, data: { deletedAt: ahora } });
    await tx.equipoCartera.updateMany({ where: { idusuario, deletedAt: null }, data: { deletedAt: ahora } });
    await registrarActividad(tx, actor, "BAJA", "Equipo", idusuario, { entidadNombre: m.usuario.nombreCompleto ?? m.usuario.nmusuario });
  });
}
