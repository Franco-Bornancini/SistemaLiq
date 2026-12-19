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
  /** La mira por el alcance «todas las empresas»: no está en su cartera. */
  fueraDeCartera: boolean;
  usuariosActivos: number;
  ultimoIngreso: string | null;
  legajosActivos: number | null;
  periodoAbierto: { anio: number; mes: number } | null;
  etapa: EtapaCartera | null;
  /** Tercerizada con legajos y sin liquidar el mes pasado. */
  atrasada: boolean;
  /** null = no tiene el módulo que lo respalda (liquidación, presentismo o importación). */
  ultimoPeriodoLiquidado: { anio: number; mes: number } | null;
  liquidacionesAbiertas: number | null;
  liquidacionesConError: number | null;
  novedadesSinAprobar: number | null;
}

/** Etapa de avance derivada de lo operativo (legajos, período, novedades, liquidación). null = sin módulo que la respalde. */
export type EtapaCartera = "SIN_LEGAJOS" | "SIN_PERIODO" | "CON_ERRORES" | "NOVEDADES" | "LIQUIDANDO" | "LISTA_PARA_LIQUIDAR" | "AL_DIA";

export interface Cartera {
  empresas: FilaCartera[];
}

// No depende de una empresa activa.
export const obtenerCartera = () => api.get<Cartera>("/cartera", { empresaId: null });
