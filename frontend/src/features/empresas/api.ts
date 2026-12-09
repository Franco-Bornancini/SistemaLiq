import { api } from "@/lib/api";

export interface Empresa {
  idempresa: number;
  idgrupo: number;
  nmempresa: string;
  razonSocial: string;
  cuit: string;
  activa: boolean;
  idcondicioniva: number | null;
  telefono: string | null;
  email: string | null;
  grupo: { idgrupo: number; nmgrupo: string };
}

export type EmpresaDatos = Pick<Empresa, "idgrupo" | "nmempresa" | "razonSocial" | "cuit" | "idcondicioniva" | "telefono" | "email">;

// Catálogo del seed del backend: los ids son estables (prisma/seed.ts).
export const CONDICIONES_IVA = ["Responsable Inscripto", "Monotributo", "Exento", "No Responsable", "Consumidor Final"].map((texto, i) => ({
  valor: String(i + 1),
  texto,
}));

export const listarEmpresas = () => api.get<Empresa[]>("/empresas");
export const crearEmpresa = (datos: EmpresaDatos) => api.post<Empresa>("/empresas", datos);
export const editarEmpresa = (id: number, datos: EmpresaDatos) => api.put<Empresa>(`/empresas/${id}`, datos);
export const cambiarEstadoEmpresa = (id: number, activa: boolean) => api.patch<Empresa>(`/empresas/${id}/estado`, { activa });
export const eliminarEmpresa = (id: number) => api.delete(`/empresas/${id}`);
