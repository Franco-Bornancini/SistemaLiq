import { api } from "@/lib/api";
import type { PerfilEquipo } from "@/types/api";

/** Miembro del equipo de Vetria con su cartera y sus módulos (GET /equipo). */
export interface MiembroEquipo extends PerfilEquipo {
  idusuario: number;
  nmusuario: string;
  nombreCompleto: string | null;
  email: string;
  activo: boolean;
  ultimoIngreso: string | null;
}

/** Lo que se reemplaza al editar: módulos, cartera y permisos de altas. */
export interface ConfigMiembro {
  modulos: string[];
  cartera: { grupos: number[]; empresas: number[] };
  puedeGestionarEmpresas: boolean;
  puedeGestionarGrupos: boolean;
}

export interface MiembroNuevo extends ConfigMiembro {
  nmusuario: string;
  nombreCompleto: string;
  email: string;
  dni: string | null;
  telefono: string | null;
  password: string;
}

// Todo el equipo es del superadmin y no depende de una empresa activa.
const sinEmpresa = { empresaId: null };
export const listarEquipo = () => api.get<MiembroEquipo[]>("/equipo", sinEmpresa);
export const crearMiembro = (datos: MiembroNuevo) => api.post<MiembroEquipo>("/equipo", datos, sinEmpresa);
export const configurarMiembro = (id: number, datos: ConfigMiembro) => api.put<MiembroEquipo>(`/equipo/${id}`, datos, sinEmpresa);
export const quitarMiembro = (id: number) => api.delete(`/equipo/${id}`, sinEmpresa);
