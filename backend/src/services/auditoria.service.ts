import type { AccionAuditoria, ModuloAuditoria, Prisma, PrismaClient, Usuario } from "@prisma/client";
import { prisma } from "./prisma";

type Cliente = PrismaClient | Prisma.TransactionClient;

export interface CambioCampo {
  campo: string;
  anterior: unknown;
  nuevo: unknown;
}

export interface OpcionesActividad {
  // Empresa en la que ocurrió (null/omitido = acción de plataforma, p. ej. alta de un grupo).
  idempresa?: number | null;
  entidadNombre?: string | null;
  // MODIFICACION: [{campo, anterior, nuevo}] (comparar siempre valores YA
  // normalizados, con el mismo alcance que el código que escribe el cambio:
  // si no, el diff marca cambios que no existieron).
  // CONSULTA_SENSIBLE: {que, motivo?}.   REAPERTURA: {motivo, estadoAnterior}.
  cambios?: CambioCampo[] | Record<string, unknown>;
  ip?: string | null;
}

// Único punto de escritura de registro_actividad (insert-only: además un trigger
// en la base rechaza UPDATE, DELETE y TRUNCATE). Recibe `client` (prisma o un
// `tx`) para insertar el registro atómicamente junto con el cambio que audita.
export async function registrarActividad(
  client: Cliente,
  actor: Pick<Usuario, "idusuario" | "nombreCompleto" | "nmusuario" | "email">,
  accion: AccionAuditoria,
  modulo: ModuloAuditoria,
  idRegistro: number | bigint,
  opciones: OpcionesActividad = {}
) {
  const cambios = opciones.cambios;
  const hayCambios = Array.isArray(cambios) ? cambios.length > 0 : cambios !== undefined;
  await client.registroActividad.create({
    data: {
      idempresa: opciones.idempresa ?? null,
      idusuarioActor: actor.idusuario,
      actorNombre: actor.nombreCompleto ?? actor.nmusuario,
      actorEmail: actor.email,
      accion,
      modulo,
      idRegistro,
      entidadNombre: opciones.entidadNombre ?? null,
      cambios: hayCambios ? (cambios as unknown as Prisma.InputJsonValue) : undefined,
      ip: opciones.ip ?? null,
    },
  });
}

// Diff de campos escalares ya normalizados. Compara por valor (Date por
// timestamp, Decimal/BigInt por string) para no generar falsos positivos.
export function diffCampos(
  anterior: Record<string, unknown>,
  nuevo: Record<string, unknown>,
  campos: string[]
): CambioCampo[] {
  const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : v === undefined ? null : v === "" ? null : typeof v === "bigint" ? v.toString() : v !== null && typeof v === "object" && "toFixed" in v ? String(v) : v);
  return campos
    .filter((c) => JSON.stringify(norm(anterior[c])) !== JSON.stringify(norm(nuevo[c])))
    .map((campo) => ({ campo, anterior: norm(anterior[campo]), nuevo: norm(nuevo[campo]) }));
}

interface FiltroActividad {
  idempresas?: number[] | "todas";
  modulo?: ModuloAuditoria;
  accion?: AccionAuditoria;
  cursor?: bigint;
  limite?: number;
}

// Historial paginado por cursor (id), más nuevo primero. `idempresas` acota a lo
// que el que consulta puede ver; "todas" solo para superadmin.
export async function listarActividad(filtro: FiltroActividad) {
  const limite = Math.min(filtro.limite ?? 50, 200);
  const where: Prisma.RegistroActividadWhereInput = {
    ...(filtro.modulo ? { modulo: filtro.modulo } : {}),
    ...(filtro.accion ? { accion: filtro.accion } : {}),
    ...(filtro.idempresas && filtro.idempresas !== "todas" ? { idempresa: { in: filtro.idempresas } } : {}),
    ...(filtro.cursor ? { idregistroactividad: { lt: filtro.cursor } } : {}),
  };
  const registros = await prisma.registroActividad.findMany({
    where,
    orderBy: { idregistroactividad: "desc" },
    take: limite + 1,
  });
  const hayMas = registros.length > limite;
  const items = hayMas ? registros.slice(0, limite) : registros;
  return { items, siguiente: hayMas ? items[items.length - 1].idregistroactividad : null };
}

// Leer un dato sensible (CBU en claro, un documento, un recibo) también se audita:
// quién, cuándo y qué. Se registra ANTES de entregar el dato.
export async function registrarConsultaSensible(
  actor: Pick<Usuario, "idusuario" | "nombreCompleto" | "nmusuario" | "email">,
  modulo: ModuloAuditoria,
  idRegistro: number | bigint,
  opciones: { idempresa: number; entidadNombre?: string | null; que: string; motivo?: string; ip?: string | null }
) {
  await registrarActividad(prisma, actor, "CONSULTA_SENSIBLE", modulo, idRegistro, {
    idempresa: opciones.idempresa,
    entidadNombre: opciones.entidadNombre ?? null,
    cambios: { que: opciones.que, ...(opciones.motivo ? { motivo: opciones.motivo } : {}) },
    ip: opciones.ip ?? null,
  });
}
