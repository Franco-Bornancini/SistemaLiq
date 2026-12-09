import { api } from "@/lib/api";

export interface Grupo {
  idgrupo: number;
  nmgrupo: string;
  activo: boolean;
}

export interface Modulo {
  idmodulo: number;
  codigo: string;
  nmmodulo: string;
  descripcion: string | null;
}

export interface Activacion {
  idgrupo: number | null;
  idempresa: number | null;
  activo: boolean;
  desde: string | null;
  hasta: string | null;
  modulo: Modulo;
}

export const listarGrupos = () => api.get<Grupo[]>("/grupos");
export const crearGrupo = (nmgrupo: string) => api.post<Grupo>("/grupos", { nmgrupo });
export const editarGrupo = (id: number, datos: { nmgrupo: string; activo: boolean }) => api.put<Grupo>(`/grupos/${id}`, datos);

export const listarModulos = () => api.get<Modulo[]>("/modulos");
export const listarActivaciones = (idgrupo: number) => api.get<Activacion[]>(`/modulos/grupos/${idgrupo}/activaciones`);
export const fijarActivacion = (datos: { codigoModulo: string; idgrupo?: number; idempresa?: number; activo: boolean; desde: string | null; hasta: string | null }) =>
  api.put("/modulos/activaciones", datos);

// Igual que el backend: encendida y con la fecha de hoy (UTC) dentro de [desde, hasta].
export function vigenteHoy(a: Activacion | undefined): boolean {
  if (!a?.activo) return false;
  const hoy = new Date().toISOString().slice(0, 10);
  if (a.desde && a.desde.slice(0, 10) > hoy) return false;
  if (a.hasta && a.hasta.slice(0, 10) < hoy) return false;
  return true;
}
