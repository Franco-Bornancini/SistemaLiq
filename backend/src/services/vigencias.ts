import { prisma } from "./prisma";
import { ServiceError } from "../utils/errores";

// Vigencias de reglas (docs/modelo-de-datos.md 7.5): extremos inclusive, hasta NULL = sin fin.
// Un tramo nuevo NO pisa al anterior: se lo cierra el día previo y se inserta el nuevo, en la
// misma transacción. El EXCLUDE de la base es la última barrera.

export interface Tramo {
  id: bigint;
  vigenteDesde: Date;
  vigenteHasta: Date | null;
}

export interface Rango {
  vigenteDesde: Date;
  vigenteHasta?: Date | null;
}

export const dia = (d: Date) => d.toISOString().slice(0, 10);
export const diaAnterior = (d: Date) => new Date(d.getTime() - 86400000);

export function validarRango(r: Rango) {
  if (r.vigenteHasta && r.vigenteHasta < r.vigenteDesde) throw new ServiceError("'vigenteHasta' no puede ser anterior a 'vigenteDesde'", 400);
}

/** Decide qué tramo existente hay que cerrar para que entre el nuevo; 409 si no se puede sin pisar. */
export function planificarTramo(existentes: Tramo[], nuevo: Rango): { cerrar: { id: bigint; vigenteHasta: Date } | null } {
  validarRango(nuevo);
  const desde = nuevo.vigenteDesde;
  const hasta = nuevo.vigenteHasta ?? null;
  const superpuestos = existentes.filter((t) => (hasta === null || t.vigenteDesde <= hasta) && (t.vigenteHasta === null || t.vigenteHasta >= desde));

  const posterior = superpuestos.find((t) => t.vigenteDesde >= desde);
  if (posterior) {
    throw new ServiceError(`Ya hay un tramo que empieza el ${dia(posterior.vigenteDesde)}: corregí ese tramo, o usá un 'vigenteHasta' anterior a esa fecha`, 409);
  }
  const previo = superpuestos[0];
  if (!previo) return { cerrar: null };
  if (hasta && previo.vigenteHasta && previo.vigenteHasta > hasta) {
    throw new ServiceError(`El tramo nuevo partiría al medio el que va del ${dia(previo.vigenteDesde)} al ${dia(previo.vigenteHasta)}`, 409);
  }
  return { cerrar: { id: previo.id, vigenteHasta: diaAnterior(desde) } };
}

/** Errores de la base que son del usuario y no un 500. */
export function traducirError(e: unknown, duplicado: string): never {
  const err = e as { code?: string; message?: string };
  if (err.code === "P2002") throw new ServiceError(duplicado, 409);
  if (err.code === "P2003") throw new ServiceError("Hay una referencia a un registro que no existe", 400);
  if (/23P01|_sin_superposicion/.test(err.message ?? "")) throw new ServiceError("La vigencia se superpone con otro tramo", 409);
  throw e;
}

type Tx = Parameters<Extract<Parameters<typeof prisma.$transaction>[0], (...a: never[]) => unknown>>[0];

export async function enTransaccion<T>(duplicado: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(fn);
  } catch (e) {
    return traducirError(e, duplicado);
  }
}

// --- Quién ve qué -------------------------------------------------------------------------------

export interface Vista {
  idempresa: number;
  /** Los datos es_demo se muestran solo a empresas demo (y al superadmin, que los administra). */
  incluirDemo: boolean;
  /** Quien escribe tiene catalogo.editar pero NO el permiso de esta empresa: puede tocar lo global, no lo propio de la empresa. */
  soloCatalogo?: boolean;
}

export async function vistaDe(idempresa: number, esSuperadmin: boolean): Promise<Vista> {
  const e = esSuperadmin ? null : await prisma.empresa.findUnique({ where: { idempresa }, select: { esDemo: true } });
  return { idempresa, incluirDemo: esSuperadmin || !!e?.esDemo };
}

export const sinDemo = (v: Vista) => (v.incluirDemo ? {} : { esDemo: false });
