import type { ModalidadEmpresa, Prisma, Usuario } from "@prisma/client";
import { prisma } from "./prisma";
import { diffCampos, registrarActividad } from "./auditoria.service";
import { resolverAccesoEmpresas } from "./permisos.service";
import { gruposDeCartera, modulosDeMiembro, permisosDeAltaDelEquipo } from "./equipo.service";
import { vigenteHoy } from "./modulos.service";
import { esEmpresaInterna } from "./plataforma";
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

// Solo en el alta: módulos que Vetria habilita para la empresa. Omitido = no se tocan las activaciones
// (hereda las de su grupo). Con lista: es la verdad (lo que el grupo tenga activo y no esté acá se apaga
// para esta empresa).
export interface AltaEmpresaInput extends EmpresaInput {
  modulos?: string[];
  // Solo uso interno (empresa de prueba de la puesta en marcha): no entra por el schema de la ruta.
  esDemo?: boolean;
}

const CAMPOS_AUDITADOS = ["idgrupo", "nmempresa", "razonSocial", "cuit", "idcondicioniva", "telefono", "email", "modalidad"];

// Alta y edición de empresas: las hace el superadmin o un miembro del equipo de Vetria con
// `puedeGestionarEmpresas` y la empresa (o el grupo, para altas y mudanzas) dentro de su cartera. Lo que no
// está en su cartera responde 404 (no se revela que existe); siendo del equipo sin el permiso, 403.
async function exigirAltaEnGrupo(actor: Usuario, idgrupo: number) {
  if (actor.esSuperadmin) return;
  const alta = await permisosDeAltaDelEquipo(actor.idusuario);
  if (!alta) throw new ServiceError("No tenés permiso para esta acción", 403);
  if (!(await gruposDeCartera(actor.idusuario)).has(idgrupo)) throw noEncontrado("Grupo");
  if (!alta.puedeGestionarEmpresas) throw new ServiceError("No tenés permiso para esta acción", 403);
}

async function exigirEdicion(actor: Usuario, idempresa: number) {
  if (actor.esSuperadmin) return;
  // Editar los datos de la empresa exige cartera de verdad: el alcance «todas las empresas» no alcanza (es del superadmin).
  if (!(await resolverAccesoEmpresas(actor.idusuario, false, { soloCartera: true })).has(idempresa)) throw noEncontrado("Empresa");
  const alta = await permisosDeAltaDelEquipo(actor.idusuario);
  if (!alta?.puedeGestionarEmpresas) throw new ServiceError("No tenés permiso para esta acción", 403);
}

// Visibilidad por membresía (no por permiso de rol): el superadmin ve todas, un
// admin de grupo las de su holding, un usuario de empresa solo las suyas.
export async function listarEmpresas(usuario: Usuario) {
  const acceso = await resolverAccesoEmpresas(usuario.idusuario, usuario.esSuperadmin);
  if (acceso.size === 0) return [];
  const filas = await prisma.empresa.findMany({
    where: { idempresa: { in: [...acceso.keys()] }, deletedAt: null },
    include: { grupo: { select: { idgrupo: true, nmgrupo: true } } },
    orderBy: { nmempresa: "asc" },
  });
  // `interna`: empresa «de la casa» de Vetria (no es un cliente). El frontend la separa de las empresas cliente.
  return filas.map((e) => ({ ...e, interna: esEmpresaInterna(e) }));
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
  // El rol del equipo de Vetria (ámbito EQUIPO) no se clona: se aplica por cartera.
  const plantillas = await tx.rol.findMany({
    where: { idempresa: null, deletedAt: null, ambito: "EMPRESA" },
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

// Lo que se va a crear y qué módulos quedan activos. Lo comparten el resumen previo (no guarda nada) y el alta.
export interface ResumenAltaEmpresa {
  empresa: { idgrupo: number; nmgrupo: string; nmempresa: string; razonSocial: string; cuit: string; modalidad: ModalidadEmpresa; telefono: string | null; email: string | null };
  rolesPlantilla: string[];
  modulos: {
    // false = no se envió lista: no se toca nada y hereda lo del grupo.
    definidos: boolean;
    habilitados: Array<{ codigo: string; nmmodulo: string }>;
    heredadosDelGrupo: Array<{ codigo: string; nmmodulo: string }>;
    apagados: Array<{ codigo: string; nmmodulo: string }>;
    activosResultantes: string[];
  };
  avisos: string[];
}

// Valida todo lo que validaría el alta y arma el plan, sin escribir nada.
async function prepararAlta(actor: Usuario, input: AltaEmpresaInput) {
  await exigirAltaEnGrupo(actor, input.idgrupo);
  await validarGrupoYCuit(input);
  const grupo = (await prisma.empresaGrupo.findFirst({ where: { idgrupo: input.idgrupo, deletedAt: null } }))!;

  const catalogo = await prisma.modulo.findMany({ where: { deletedAt: null }, orderBy: { idmodulo: "asc" } });
  const solicitados = input.modulos === undefined ? null : [...new Set(input.modulos)];
  if (solicitados) {
    const desconocidos = solicitados.filter((c) => !catalogo.some((m) => m.codigo === c));
    if (desconocidos.length > 0) throw new ServiceError(`Módulos inexistentes: ${desconocidos.join(", ")}`, 400);
    // Un miembro del equipo no puede habilitar módulos que él no tiene.
    if (!actor.esSuperadmin) {
      const propios = await modulosDeMiembro(actor.idusuario);
      const fuera = solicitados.filter((c) => !propios.has(c));
      if (fuera.length > 0) throw new ServiceError(`No podés habilitar módulos que no tenés: ${fuera.join(", ")}`, 403);
    }
  }

  // Módulos que el grupo ya tiene activos hoy (la empresa nueva los heredaría).
  const hoy = new Date();
  const filasGrupo = await prisma.moduloActivo.findMany({ where: { idgrupo: input.idgrupo, deletedAt: null } });
  const activosGrupo = new Set(filasGrupo.filter((f) => vigenteHoy(f, hoy)).map((f) => catalogo.find((m) => m.idmodulo === f.idmodulo)?.codigo).filter((c): c is string => !!c));
  const info = (codigos: Iterable<string>) => [...codigos].map((c) => ({ codigo: c, nmmodulo: catalogo.find((m) => m.codigo === c)!.nmmodulo }));

  const habilitados = solicitados ?? [];
  const apagados = solicitados ? [...activosGrupo].filter((c) => !solicitados.includes(c)) : [];
  const activosResultantes = solicitados ?? [...activosGrupo];

  const modalidad = input.modalidad ?? "AUTOGESTION";
  const plantillas = await prisma.rol.findMany({ where: { idempresa: null, deletedAt: null, ambito: "EMPRESA" }, orderBy: { idrol: "asc" }, select: { nmrol: true } });
  const avisos: string[] = [];
  if (solicitados === null) avisos.push("No se indicaron módulos: la empresa hereda los del grupo.");
  if (solicitados && solicitados.length === 0) avisos.push("La empresa queda sin ningún módulo habilitado.");
  if (modalidad === "TERCERIZADA" && !activosResultantes.includes("LIQUIDACION")) avisos.push("Es tercerizada pero el módulo de liquidación no queda habilitado.");

  const resumen: ResumenAltaEmpresa = {
    empresa: { idgrupo: grupo.idgrupo, nmgrupo: grupo.nmgrupo, nmempresa: input.nmempresa, razonSocial: input.razonSocial, cuit: input.cuit, modalidad, telefono: input.telefono || null, email: input.email || null },
    rolesPlantilla: plantillas.map((p) => p.nmrol),
    modulos: {
      definidos: solicitados !== null,
      habilitados: info(habilitados),
      heredadosDelGrupo: solicitados === null ? info(activosGrupo) : [],
      apagados: info(apagados),
      activosResultantes: [...activosResultantes].sort(),
    },
    avisos,
  };
  return { resumen, catalogo, habilitados, apagados };
}

// Chequeo previo del alta ("¿qué voy a crear?"): corre las mismas validaciones que `crearEmpresa` y devuelve
// el resumen, sin guardar nada.
export async function resumenAltaEmpresa(admin: Usuario, input: AltaEmpresaInput): Promise<ResumenAltaEmpresa> {
  return (await prepararAlta(admin, input)).resumen;
}

export async function crearEmpresa(admin: Usuario, input: AltaEmpresaInput) {
  const { resumen, catalogo, habilitados, apagados } = await prepararAlta(admin, input);
  const idmodulo = (codigo: string) => catalogo.find((m) => m.codigo === codigo)!.idmodulo;
  const empresa = await prisma.$transaction(async (tx) => {
    const e = await tx.empresa.create({
      data: {
        idgrupo: input.idgrupo,
        nmempresa: input.nmempresa,
        razonSocial: input.razonSocial,
        cuit: input.cuit,
        idcondicioniva: input.idcondicioniva ?? null,
        telefono: input.telefono ?? null,
        email: input.email ?? null,
        modalidad: input.modalidad ?? "AUTOGESTION",
        ...(input.esDemo ? { esDemo: true } : {}),
      },
    });
    await clonarRolesPlantilla(e.idempresa, tx);
    if (resumen.modulos.definidos) {
      await tx.moduloActivo.createMany({
        data: [
          ...habilitados.map((c) => ({ idmodulo: idmodulo(c), idempresa: e.idempresa, activo: true })),
          ...apagados.map((c) => ({ idmodulo: idmodulo(c), idempresa: e.idempresa, activo: false })),
        ],
      });
    }
    await registrarActividad(tx, admin, "ALTA", "Empresas", e.idempresa, {
      idempresa: e.idempresa,
      entidadNombre: e.nmempresa,
      cambios: [
        { campo: "cuit", anterior: null, nuevo: e.cuit },
        { campo: "modalidad", anterior: null, nuevo: e.modalidad },
        ...(resumen.modulos.definidos ? [{ campo: "modulos", anterior: null, nuevo: resumen.modulos.activosResultantes }] : []),
      ],
    });
    return e;
  });
  return { ...empresa, resumen };
}

export async function editarEmpresa(admin: Usuario, idempresa: number, input: EmpresaInput) {
  // Quien no es superadmin solo ve (y por lo tanto solo puede editar) lo que le toca: una
  // empresa ajena es 404 antes de cualquier otro chequeo.
  await exigirEdicion(admin, idempresa);
  const existente = await prisma.empresa.findFirst({ where: { idempresa, deletedAt: null } });
  if (!existente) throw noEncontrado("Empresa");
  // Pasarla a otro grupo exige tener ese grupo en la cartera y poder gestionar empresas.
  if (input.idgrupo !== existente.idgrupo) await exigirAltaEnGrupo(admin, input.idgrupo);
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
