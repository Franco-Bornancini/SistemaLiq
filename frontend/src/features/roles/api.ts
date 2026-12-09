import { api } from "@/lib/api";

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

/** Permisos agrupados por módulo, en el orden en que los manda el backend. */
export function agruparPorModulo(permisos: Permiso[]): [string, Permiso[]][] {
  const grupos = new Map<string, Permiso[]>();
  for (const p of permisos) grupos.set(p.modulo, [...(grupos.get(p.modulo) ?? []), p]);
  return [...grupos];
}
