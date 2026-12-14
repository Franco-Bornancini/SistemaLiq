import { api } from "@/lib/api";

export interface Usuario {
  idusuario: number;
  nmusuario: string;
  nombreCompleto: string | null;
  email: string;
  activo: boolean;
  idrol: number;
  nmrol: string;
  /**
   * 'empresa': cuenta de la empresa (se administra acá); 'grupo': administra todas las empresas del grupo;
   * 'equipo': personal de Vetria con esta empresa en su cartera. Los dos últimos no se tocan desde la empresa.
   */
  origen: "empresa" | "grupo" | "equipo";
  /** Solo si viene por grupo. */
  nmgrupo?: string | null;
  dni: string | null;
  telefono: string | null;
  ultimoIngreso: string | null;
  alta: string;
}

export interface UsuarioDetalle extends Usuario {
  excepciones: Excepcion[];
}

export type TipoExcepcion = "ALLOW" | "DENY";

export interface Excepcion {
  clave: string;
  tipo: TipoExcepcion;
}

export interface UsuarioNuevo {
  nmusuario: string;
  nombreCompleto: string;
  email: string | null;
  dni: string;
  telefono: string | null;
  idrol: number;
  password: string;
}

export const listarUsuarios = () => api.get<Usuario[]>("/usuarios");
export const obtenerUsuario = (id: number) => api.get<UsuarioDetalle>(`/usuarios/${id}`);
export const crearUsuario = (datos: UsuarioNuevo) => api.post<{ idusuario: number }>("/usuarios", datos);
export const editarUsuario = (id: number, datos: { nombreCompleto: string; telefono: string | null; idrol: number }) => api.put(`/usuarios/${id}`, datos);
export const quitarUsuario = (id: number) => api.delete(`/usuarios/${id}`);
export const cambiarEstadoCuenta = (id: number, activo: boolean) => api.patch<void>(`/usuarios/${id}/estado`, { activo });
export const listarExcepciones = (id: number) => api.get<Excepcion[]>(`/usuarios/${id}/permisos`);
export const fijarExcepcion = (id: number, clave: string, tipo: TipoExcepcion | null) => api.put<void>(`/usuarios/${id}/permisos`, { clave, tipo });
