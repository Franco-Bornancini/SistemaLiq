import { api, ApiError } from "@/lib/api";
import type { Modalidad } from "@/types/api";

export interface Empresa {
  idempresa: number;
  idgrupo: number;
  nmempresa: string;
  razonSocial: string;
  cuit: string;
  activa: boolean;
  modalidad: Modalidad;
  idcondicioniva: number | null;
  telefono: string | null;
  email: string | null;
  grupo: { idgrupo: number; nmgrupo: string };
}

export type EmpresaDatos = Pick<Empresa, "idgrupo" | "nmempresa" | "razonSocial" | "cuit" | "idcondicioniva" | "telefono" | "email" | "modalidad">;

// Catálogo del seed del backend: los ids son estables (prisma/seed.ts).
export const CONDICIONES_IVA = ["Responsable Inscripto", "Monotributo", "Exento", "No Responsable", "Consumidor Final"].map((texto, i) => ({
  valor: String(i + 1),
  texto,
}));

export const listarEmpresas = () => api.get<Empresa[]>("/empresas");
/** Alta: los datos más los módulos que Vetria habilita (omitido = hereda los del grupo). */
export type EmpresaAlta = EmpresaDatos & { modulos?: string[] };

interface ModuloInfo {
  codigo: string;
  nmmodulo: string;
}

/** Lo que va a crear el alta (POST /empresas/resumen) sin guardar nada; el alta devuelve el mismo `resumen`. */
export interface ResumenAlta {
  empresa: { idgrupo: number; nmgrupo: string; nmempresa: string; razonSocial: string; cuit: string; modalidad: Modalidad; telefono: string | null; email: string | null };
  rolesPlantilla: string[];
  modulos: {
    /** false = no se envió lista: no se toca nada y hereda lo del grupo. */
    definidos: boolean;
    habilitados: ModuloInfo[];
    heredadosDelGrupo: ModuloInfo[];
    /** Activos en el grupo que quedan apagados solo para esta empresa. */
    apagados: ModuloInfo[];
    activosResultantes: string[];
  };
  avisos: string[];
}

export const resumirAltaEmpresa = (datos: EmpresaAlta) => api.post<ResumenAlta>("/empresas/resumen", datos);
export const crearEmpresa = (datos: EmpresaAlta) => api.post<Empresa & { resumen: ResumenAlta }>("/empresas", datos);
export const editarEmpresa = (id: number, datos: EmpresaDatos) => api.put<Empresa>(`/empresas/${id}`, datos);
export const cambiarEstadoEmpresa = (id: number, activa: boolean) => api.patch<Empresa>(`/empresas/${id}/estado`, { activa });
export const eliminarEmpresa = (id: number) => api.delete(`/empresas/${id}`);

/** 403 y 404 de alta/edición con un texto que explique qué pasó (el 404 es una cuenta o empresa ajena). */
export function explicarErrorEmpresa(err: unknown, accion: "crear" | "editar"): unknown {
  if (!(err instanceof ApiError)) return err;
  // Módulos inexistentes o que quien da el alta no tiene: el mensaje del backend ya dice cuáles.
  if ((err.status === 400 || err.status === 403) && /módulo/i.test(err.message)) return new ApiError(`Módulos: ${err.message}. Volvé atrás y revisá la selección.`, err.status);
  if (err.status === 403) return new ApiError(`No tenés permiso para ${accion} empresas en esa cuenta. Pedile a un administrador que te dé el permiso «empresas.${accion === "crear" ? "crear" : "editar"}» en la cuenta.`, 403);
  if (err.status === 404) return new ApiError(accion === "crear" ? "No encontramos esa cuenta: puede que no sea una de las tuyas." : "No encontramos la empresa o la cuenta de destino: puede que no sea una de las tuyas o que ya no exista.", 404);
  return err;
}
