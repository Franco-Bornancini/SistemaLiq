import { api } from "@/lib/api";
import type { CodigoModulo } from "@/types/api";

export interface Rol {
  idrol: number;
  nmrol: string;
  permisos: string[];
}

export interface Permiso {
  idpermiso: number;
  clave: string;
  nmpermiso: string;
  modulo: string;
}

export const listarRoles = () => api.get<Rol[]>("/roles");
export const listarPermisos = () => api.get<Permiso[]>("/permisos");
export const crearRol = (datos: { nmrol: string; permisos: string[] }) => api.post<{ idrol: number }>("/roles", datos);
export const editarRol = (idrol: number, datos: { nmrol: string; permisos: string[]; aplicarACascada: boolean }) =>
  api.put<{ idrol: number; cambios: boolean }>(`/roles/${idrol}`, datos);
export const eliminarRol = (idrol: number) => api.delete(`/roles/${idrol}`);

/** Rol plantilla reservado para el portal del colaborador (todavía no tiene pantallas). */
export const ROL_COLABORADOR = "Colaborador";

const NOMBRES_MODULO: Record<string, string> = {
  LIQUIDACION: "Liquidación",
  IMPORTACION: "Importación",
  PRESENTISMO: "Presentismo",
  REPORTES: "Reportes",
  PORTAL: "Portal del colaborador",
};

/**
 * Módulos que respaldan un permiso (alcanza con uno), o null si no depende de ninguno. Es el mapa del
 * backend (docs/modelo-dos-ramas.md §4): el backend responde 400 si un rol lleva permisos de un módulo
 * que la empresa no tiene habilitado; acá se deshabilitan antes de llegar a eso.
 */
export function modulosDePermiso(clave: string): CodigoModulo[] | null {
  const prefijo = clave.split(".")[0];
  switch (prefijo) {
    case "liquidaciones":
    case "recibos":
      return ["LIQUIDACION"];
    case "importaciones":
      return ["IMPORTACION"];
    case "reportes":
      return ["REPORTES"];
    case "novedades":
      return ["PRESENTISMO", "IMPORTACION"];
    case "periodos":
      return ["PRESENTISMO", "IMPORTACION", "LIQUIDACION"];
    case "portal":
      return ["PORTAL"];
    default:
      return null;
  }
}

/** «Liquidación» o «Presentismo o Importación», para explicar qué módulo falta. */
export const nombreDeModulos = (codigos: string[]) => codigos.map((c) => NOMBRES_MODULO[c] ?? c).join(" o ");

/** Permisos agrupados por módulo, en el orden en que los manda el backend. */
export function agruparPorModulo(permisos: Permiso[]): [string, Permiso[]][] {
  const grupos = new Map<string, Permiso[]>();
  for (const p of permisos) grupos.set(p.modulo, [...(grupos.get(p.modulo) ?? []), p]);
  return [...grupos];
}
