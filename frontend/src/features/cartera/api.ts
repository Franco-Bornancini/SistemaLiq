import { api } from "@/lib/api";
import type { Modalidad } from "@/types/api";

/** Una empresa de la cartera: solo datos agregados, nunca datos de personas. */
export interface FilaCartera {
  idempresa: number;
  nmempresa: string;
  idgrupo: number;
  nmgrupo: string;
  modalidad: Modalidad;
  activa: boolean;
  /** Módulos efectivos para quien mira. */
  modulos: string[];
  usuariosActivos: number;
  ultimoIngreso: string | null;
  /** null = no tiene el módulo que lo respalda (liquidación, presentismo o importación). */
  ultimoPeriodoLiquidado: { anio: number; mes: number } | null;
  liquidacionesAbiertas: number | null;
  liquidacionesConError: number | null;
  novedadesSinAprobar: number | null;
}

export interface Cartera {
  empresas: FilaCartera[];
}

// No depende de una empresa activa.
export const obtenerCartera = () => api.get<Cartera>("/cartera", { empresaId: null });
