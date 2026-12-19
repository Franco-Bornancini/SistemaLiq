import type { AlcanceEquipo, ModalidadEmpresa, Usuario, VistaSeguimiento } from "@prisma/client";
import { prisma } from "./prisma";
import { supabaseAdmin } from "./supabase";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { recortarParaMiembroEquipo, recortarParaSoporte } from "./modulosPermisos";
import { emailInterno } from "../utils/emailInterno";
import { noEncontrado, ServiceError } from "../utils/errores";

// Rama 1 (equipo de Vetria): miembros, cartera y módulos por miembro. Ver docs/modelo-dos-ramas.md.

export const ID_ROL_EQUIPO = 7; // plantilla "Equipo de Vetria"
export const ID_ROL_EQUIPO_CATALOGO = 100; // plantilla "Equipo de Vetria (con catálogo)": suma el permiso catalogo.editar
export const ID_ROL_EQUIPO_CATALOGO_VER = 101; // plantilla "Equipo de Vetria (ve el catálogo)": suma catalogo.ver
export const PERMISO_CATALOGO = "catalogo.editar";
export const PERMISO_CATALOGO_VER = "catalogo.ver";
export type NivelCatalogo = "NINGUNO" | "VER" | "EDITAR";

// ¿Puede escribir el catálogo GLOBAL (convenios, conceptos de sistema y de convenio, parámetros legales)?
// Superadmin, o miembro del equipo de Vetria cuyo rol del equipo tenga catalogo.editar. No depende de la
// cartera, y nunca sale de un rol de empresa: un administrador de empresa cliente no entra por acá.
export const puedeEditarCatalogo = (usuario: Pick<Usuario, "idusuario" | "esSuperadmin">) => tieneCatalogo(usuario, [PERMISO_CATALOGO]);
// ¿Puede VER el catálogo global sin tener una empresa? (quien lo edita también lo ve).
export const puedeVerCatalogo = (usuario: Pick<Usuario, "idusuario" | "esSuperadmin">) => tieneCatalogo(usuario, [PERMISO_CATALOGO_VER, PERMISO_CATALOGO]);

async function tieneCatalogo(usuario: Pick<Usuario, "idusuario" | "esSuperadmin">, claves: string[]): Promise<boolean> {
  if (usuario.esSuperadmin) return true;
  const m = await prisma.equipoMiembro.findFirst({
    where: {
      idusuario: usuario.idusuario,
      deletedAt: null,
      rol: { deletedAt: null, ambito: "EQUIPO", rolPermisos: { some: { deletedAt: null, permiso: { clave: { in: claves }, deletedAt: null } } } },
    },
    select: { idusuario: true },
  });
  return !!m;
}

export interface AccesoEquipo {
  idrol: number;
  activa: boolean;
  modalidad: ModalidadEmpresa;
  // Permisos efectivos: los del rol, recortados por modalidad y por los módulos del miembro.
  permisos: Set<string>;
  // Módulos que el superadmin le dio al miembro (se cruzan con los de la empresa al usarlos).
  modulosPermitidos: Set<string>;
  // true si en esta empresa solo puede mirar: autogestión (esté o no en su cartera).
  soloLectura: boolean;
  // true si la empresa NO está en su cartera y entra por el alcance "todas las empresas".
  fueraDeCartera: boolean;
}

type Db = Pick<typeof prisma, "$queryRaw">;

// Acceso del miembro a VARIAS empresas por su cartera, con una sola consulta. Las empresas fuera de la cartera
// (o dadas de baja) no aparecen. Devuelve un Map vacío si el usuario no es del equipo.
export async function resolverAccesoEquipo(idusuario: number, idempresas: number[], db: Db = prisma): Promise<Map<number, AccesoEquipo>> {
  if (idempresas.length === 0) return new Map();
  const filas = await db.$queryRaw<{ idempresa: number; activa: boolean; modalidad: ModalidadEmpresa; idrol: number; en_cartera: boolean; permisos: string[]; modulos: string[] }[]>`
    SELECT e.idempresa, e.activa, e.modalidad::text AS modalidad, em.idrol,
      EXISTS (
        SELECT 1 FROM equipo_cartera c
        WHERE c.idusuario = em.idusuario AND c.deleted_at IS NULL AND (c.idempresa = e.idempresa OR c.idgrupo = e.idgrupo)
      ) AS en_cartera,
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
      AND (
        em.alcance_empresas = 'TODAS_LECTURA'
        OR EXISTS (
          SELECT 1 FROM equipo_cartera c
          WHERE c.idusuario = em.idusuario AND c.deleted_at IS NULL AND (c.idempresa = e.idempresa OR c.idgrupo = e.idgrupo)
        )
      )
  `;
  const acceso = new Map<number, AccesoEquipo>();
  for (const f of filas) {
    const modulosPermitidos = new Set(f.modulos);
    const fueraDeCartera = !f.en_cartera;
    // El alcance define QUÉ EMPRESAS ve; lo que puede hacer lo definen su rol y sus módulos. Solo mira donde la
    // modalidad lo manda (autogestión: la liquida el cliente), en su cartera o fuera de ella.
    const soloLectura = f.modalidad === "AUTOGESTION";
    const base = soloLectura ? recortarParaSoporte(f.permisos) : new Set(f.permisos);
    acceso.set(f.idempresa, {
      idrol: f.idrol,
      activa: f.activa,
      modalidad: f.modalidad,
      permisos: recortarParaMiembroEquipo(base, modulosPermitidos),
      modulosPermitidos,
      soloLectura,
      fueraDeCartera,
    });
  }
  return acceso;
}

export interface PerfilEquipo {
  idrol: number;
  nmrol: string;
  puedeGestionarEmpresas: boolean;
  puedeGestionarGrupos: boolean;
  // Catálogo general según el rol del equipo: catalogo.editar (cargarlo y mantenerlo) y catalogo.ver (verlo sin empresa).
  puedeEditarCatalogo: boolean;
  puedeVerCatalogo: boolean;
  catalogo: NivelCatalogo;
  // CARTERA: solo las empresas de su cartera. TODAS_LECTURA (hoy «todas las empresas»): ve todas las demás y actúa según su rol y módulos.
  alcanceEmpresas: AlcanceEquipo;
  // Qué ve del seguimiento de la cartera (tablero y panel): NINGUNA / ASIGNADAS (su cartera) / TODAS (todo lo que su alcance deja mirar).
  vistaSeguimiento: VistaSeguimiento;
  modulos: string[];
  cartera: {
    grupos: Array<{ idgrupo: number; nmgrupo: string }>;
    empresas: Array<{ idempresa: number; nmempresa: string; idgrupo: number }>;
  };
}

// Configuración de un miembro del equipo (null si no lo es). Los superadmin no son "miembros": ven todo.
export async function perfilDeEquipo(idusuario: number): Promise<PerfilEquipo | null> {
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, include: { rol: { include: { rolPermisos: { where: { deletedAt: null, permiso: { clave: { in: [PERMISO_CATALOGO, PERMISO_CATALOGO_VER] }, deletedAt: null } }, select: { permiso: { select: { clave: true } } } } } } } });
  if (!m) return null;
  const [modulos, cartera] = await Promise.all([
    prisma.equipoModulo.findMany({ where: { idusuario, deletedAt: null, modulo: { deletedAt: null } }, include: { modulo: true } }),
    prisma.equipoCartera.findMany({
      where: { idusuario, deletedAt: null },
      include: { grupo: { select: { idgrupo: true, nmgrupo: true, deletedAt: true } }, empresa: { select: { idempresa: true, nmempresa: true, idgrupo: true, deletedAt: true } } },
    }),
  ]);
  const clavesCatalogo = new Set(m.rol.deletedAt === null ? m.rol.rolPermisos.map((x) => x.permiso.clave) : []);
  const editaCatalogo = clavesCatalogo.has(PERMISO_CATALOGO);
  const veCatalogo = editaCatalogo || clavesCatalogo.has(PERMISO_CATALOGO_VER);
  return {
    idrol: m.idrol,
    nmrol: m.rol.nmrol,
    puedeGestionarEmpresas: m.puedeGestionarEmpresas,
    puedeGestionarGrupos: m.puedeGestionarGrupos,
    puedeEditarCatalogo: editaCatalogo,
    puedeVerCatalogo: veCatalogo,
    catalogo: (editaCatalogo ? "EDITAR" : veCatalogo ? "VER" : "NINGUNO") as NivelCatalogo,
    alcanceEmpresas: m.alcanceEmpresas,
    vistaSeguimiento: m.vistaSeguimiento,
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
  // Con alcance «todas las empresas» ve todos los grupos (dar de alta o editar empresas y grupos sigue exigiendo cartera).
  const miembro = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, select: { alcanceEmpresas: true } });
  if (miembro?.alcanceEmpresas === "TODAS_LECTURA") {
    return (await prisma.empresaGrupo.findMany({ where: { deletedAt: null }, select: { idgrupo: true } })).map((g) => g.idgrupo);
  }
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
  // Atajo para elegir el rol del equipo: EDITAR = "con catálogo", VER = "ve el catálogo", NINGUNO = el común.
  // Si falta (y tampoco viene idrol) al editar se conserva el rol que ya tenía.
  catalogo?: NivelCatalogo;
  // Alcance de empresas. Si falta, se conserva el que tenía (CARTERA en un alta). Solo lo asigna el superadmin.
  alcanceEmpresas?: AlcanceEquipo;
  // Seguimiento de la cartera. Si falta, se conserva el que tenía (NINGUNA en un alta). Solo lo asigna el superadmin.
  vistaSeguimiento?: VistaSeguimiento;
}

export interface MiembroNuevo extends ConfigMiembro {
  nmusuario: string;
  nombreCompleto: string;
  email?: string | null;
  dni?: string | null;
  telefono?: string | null;
  password: string;
}

// Defensa en profundidad: las rutas de /equipo ya exigen superadmin, pero el equipo SOLO lo administra el superadmin
// aunque alguien llame a estas funciones desde otro lado (un miembro con usuarios.crear no crea ni toca a otro miembro).
function exigirSuperadmin(actor: Pick<Usuario, "esSuperadmin">) {
  if (!actor.esSuperadmin) throw new ServiceError("Solo un superadmin puede administrar el equipo de Vetria", 403);
}

// ¿Es un miembro vigente del equipo? Un administrador de empresa no puede tocar a quien es del equipo.
export async function esMiembroDelEquipo(idusuario: number): Promise<boolean> {
  return !!(await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, select: { idusuario: true } }));
}

function traerMiembros(idusuario?: number) {
  return prisma.equipoMiembro.findMany({
    where: { deletedAt: null, usuario: { deletedAt: null }, ...(idusuario ? { idusuario } : {}) },
    include: { usuario: true },
    orderBy: { idusuario: "asc" },
  });
}

async function armarFila(m: Awaited<ReturnType<typeof traerMiembros>>[number]) {
  const perfil = (await perfilDeEquipo(m.idusuario))!;
  return {
    idusuario: m.idusuario,
    nmusuario: m.usuario.nmusuario,
    nombreCompleto: m.usuario.nombreCompleto,
    email: m.usuario.email,
    dni: m.usuario.dni,
    telefono: m.usuario.telefono,
    activo: m.usuario.activo,
    ultimoIngreso: m.usuario.lastSignInAt,
    alta: m.usuario.createdAt,
    ...perfil,
  };
}

export async function listarEquipo() {
  return Promise.all((await traerMiembros()).map(armarFila));
}

export async function obtenerMiembro(idusuario: number) {
  const [m] = await traerMiembros(idusuario);
  if (!m) throw noEncontrado("Miembro del equipo");
  return armarFila(m);
}

// Datos básicos de la persona (el DNI y el email son su acceso: no se cambian desde acá).
export async function editarDatosMiembro(actor: Usuario, idusuario: number, input: { nombreCompleto: string; telefono?: string | null }) {
  exigirSuperadmin(actor);
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, include: { usuario: true } });
  if (!m) throw noEncontrado("Miembro del equipo");
  const nuevo = { nombreCompleto: input.nombreCompleto, telefono: input.telefono || null };
  const cambios = diffCampos(m.usuario as unknown as Record<string, unknown>, nuevo, ["nombreCompleto", "telefono"]);
  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({ where: { idusuario }, data: nuevo });
    if (cambios.length > 0) await registrarActividad(tx, actor, "MODIFICACION", "Equipo", idusuario, { entidadNombre: input.nombreCompleto, cambios });
  });
  return obtenerMiembro(idusuario);
}

async function validarConfig(config: ConfigMiembro) {
  const idrol = config.idrol ?? (config.catalogo === "EDITAR" ? ID_ROL_EQUIPO_CATALOGO : config.catalogo === "VER" ? ID_ROL_EQUIPO_CATALOGO_VER : ID_ROL_EQUIPO);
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
    alcanceEmpresas: config.alcanceEmpresas ?? antes?.alcanceEmpresas ?? ("CARTERA" as AlcanceEquipo),
    vistaSeguimiento: config.vistaSeguimiento ?? antes?.vistaSeguimiento ?? ("NINGUNA" as VistaSeguimiento),
    deletedAt: null,
  };
  // Mirar TODAS las empresas exige poder mirarlas: el alcance «todas las empresas».
  if (datos.vistaSeguimiento === "TODAS" && datos.alcanceEmpresas !== "TODAS_LECTURA") {
    throw new ServiceError("Para seguir a todas las empresas, el alcance tiene que ser «todas las empresas»", 400);
  }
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
    { campo: "alcanceEmpresas", anterior: antes?.alcanceEmpresas ?? null, nuevo: datos.alcanceEmpresas },
    { campo: "vistaSeguimiento", anterior: antes?.vistaSeguimiento ?? null, nuevo: datos.vistaSeguimiento },
    { campo: "catalogo", anterior: antes?.catalogo ?? null, nuevo: v.rol.idrol === ID_ROL_EQUIPO_CATALOGO ? "EDITAR" : v.rol.idrol === ID_ROL_EQUIPO_CATALOGO_VER ? "VER" : "NINGUNO" },
  ];
  await registrarActividad(tx, actor, alta ? "ALTA" : "MODIFICACION", "Equipo", idusuario, { entidadNombre: nombre, cambios });
}

// Alta de la cuenta (Auth + usuario) como miembro del equipo. Si el email ya existe como usuario común
// no se toca su cuenta: solo se lo suma al equipo.
export async function crearMiembro(actor: Usuario, input: MiembroNuevo) {
  exigirSuperadmin(actor);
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
  exigirSuperadmin(actor);
  const m = await prisma.equipoMiembro.findFirst({ where: { idusuario, deletedAt: null }, include: { usuario: true } });
  if (!m) throw noEncontrado("Miembro del equipo");
  // Sin rol ni atajo en el pedido, el miembro conserva el que tenía (si no, volvería al rol común).
  const pedido = config.idrol === undefined && config.catalogo === undefined ? { ...config, idrol: m.idrol } : config;
  const v = await validarConfig(pedido);
  await prisma.$transaction((tx) => aplicarConfig(tx, actor, idusuario, m.usuario.nombreCompleto ?? m.usuario.nmusuario, pedido, v, false));
  return obtenerMiembro(idusuario);
}

// Lo saca del equipo (no borra el usuario ni su cuenta). Pierde cartera y módulos.
export async function quitarMiembro(actor: Usuario, idusuario: number) {
  exigirSuperadmin(actor);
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
