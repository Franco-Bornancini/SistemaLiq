import { api } from "@/lib/api";

export interface Registro {
  idregistroactividad: string;
  createdAt: string;
  accion: string;
  modulo: string;
  idRegistro: string;
  entidadNombre: string | null;
  actorNombre: string | null;
  actorEmail: string | null;
  ip?: string | null;
  cambios: unknown;
}

// Mismos valores que los enums AccionAuditoria y ModuloAuditoria del backend.
export const ACCIONES: Record<string, string> = {
  ALTA: "Alta",
  MODIFICACION: "Modificación",
  BAJA: "Baja",
  CONSULTA_SENSIBLE: "Consulta sensible",
  CIERRE: "Cierre",
  REAPERTURA: "Reapertura",
  IMPORTACION: "Importación",
  ACCESO_EQUIPO: "Acceso del equipo de Vetria",
};

export const MODULOS: Record<string, string> = {
  Usuarios: "Usuarios",
  Empresas: "Empresas",
  Grupos: "Grupos",
  Roles: "Roles",
  Modulos: "Módulos",
  Convenios: "Convenios",
  Conceptos: "Conceptos",
  Parametros: "Parámetros",
  Catalogos: "Catálogos",
  Legajos: "Legajos",
  DatosBancarios: "Datos bancarios",
  Documentos: "Documentos",
  Novedades: "Novedades",
  Importaciones: "Importaciones",
  Periodos: "Períodos",
  Liquidaciones: "Liquidaciones",
  Recibos: "Recibos",
  Equipo: "Equipo de Vetria",
};

export function listarActividad({ modulo, accion, cursor }: { modulo: string; accion: string; cursor?: string }) {
  const q = new URLSearchParams({ limite: "50" });
  if (modulo !== "todos") q.set("modulo", modulo);
  if (accion !== "todos") q.set("accion", accion);
  if (cursor) q.set("cursor", cursor);
  return api.get<{ items: Registro[]; siguiente: string | null }>(`/auditoria?${q}`);
}
