import { api } from "@/lib/api";
import type { AlcanceEmpresas, PerfilEquipo, VistaSeguimiento } from "@/types/api";

/** Miembro del equipo de Vetria con su cartera y sus módulos (GET /equipo). */
export interface MiembroEquipo extends PerfilEquipo {
  idusuario: number;
  nmusuario: string;
  nombreCompleto: string | null;
  email: string;
  dni: string | null;
  telefono: string | null;
  activo: boolean;
  ultimoIngreso: string | null;
  alta: string;
}

export const sinCarteraDe = (m: MiembroEquipo) => m.cartera.grupos.length === 0 && m.cartera.empresas.length === 0;

export type NivelCatalogo = "NINGUNO" | "VER" | "EDITAR";

/** Lo que se reemplaza al editar: módulos, cartera y permisos de altas. */
export interface ConfigMiembro {
  modulos: string[];
  cartera: { grupos: number[]; empresas: number[] };
  puedeGestionarEmpresas: boolean;
  puedeGestionarGrupos: boolean;
  /** Catálogo general (convenios, conceptos y parámetros legales): sin acceso propio, solo ver, o ver y mantener. */
  catalogo: NivelCatalogo;
  /** Solo el superadmin lo asigna. */
  alcanceEmpresas: AlcanceEmpresas;
  /** Seguimiento de la cartera (solo el superadmin lo asigna). */
  vistaSeguimiento: VistaSeguimiento;
}

export interface MiembroNuevo extends ConfigMiembro {
  nmusuario: string;
  nombreCompleto: string;
  email: string | null;
  dni: string;
  telefono: string | null;
  password: string;
}

// Todo el equipo es del superadmin y no depende de una empresa activa.
const sinEmpresa = { empresaId: null };
export const listarEquipo = () => api.get<MiembroEquipo[]>("/equipo", sinEmpresa);
export const crearMiembro = (datos: MiembroNuevo) => api.post<MiembroEquipo>("/equipo", datos, sinEmpresa);
export const configurarMiembro = (id: number, datos: ConfigMiembro) => api.put<MiembroEquipo>(`/equipo/${id}`, datos, sinEmpresa);
export const quitarMiembro = (id: number) => api.delete(`/equipo/${id}`, sinEmpresa);
export const editarDatosMiembro = (id: number, datos: { nombreCompleto: string; telefono: string | null }) => api.put<MiembroEquipo>(`/equipo/${id}/datos`, datos, sinEmpresa);
export const cambiarEstadoMiembro = (id: number, activo: boolean) => api.patch<MiembroEquipo>(`/equipo/${id}/estado`, { activo }, sinEmpresa);
