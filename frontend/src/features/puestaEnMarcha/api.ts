import { api } from "@/lib/api";

// Contrato con el backend (docs/puesta-en-marcha.md): el estado de cada paso se calcula
// en vivo, así que volver a pedirlo es "verificar de nuevo".
export type EstadoPaso = "pendiente" | "completo" | "bloqueado" | "con_problemas";

export interface PasoPuestaEnMarcha {
  clave: string;
  orden: number;
  titulo: string;
  /** Qué es y para qué sirve, en lenguaje simple. */
  explicacion: string;
  estado: EstadoPaso;
  detalle: string;
  problemas: string[];
  /** Claves de los pasos previos que lo bloquean. */
  faltaPara: string[];
  /** Ruta de la pantalla donde se carga. */
  rutaFrontend: string;
  accion?: { tipo: "cargar_plantilla" | "ir"; etiqueta: string };
}

export interface ContextoPuestaEnMarcha {
  nmempresa: string;
  esPrueba: boolean;
  modalidad: string;
  /** Mes evaluado. */
  anio: number;
  mes: number;
  fechaReglas: string;
  convenios: { idconvenio: number; codigo: string; nmconvenio: string }[];
}

export interface PuestaEnMarcha {
  empresaId: number;
  listoParaLiquidar: boolean;
  contexto: ContextoPuestaEnMarcha;
  pasos: PasoPuestaEnMarcha[];
}

export interface EmpresaPrueba {
  idempresa: number;
  nmempresa?: string;
}

export const obtenerPuestaEnMarcha = (empresaId: number) => api.get<PuestaEnMarcha>(`/empresas/${empresaId}/puesta-en-marcha`);
export const crearEmpresaPrueba = () => api.post<EmpresaPrueba>("/empresas/prueba", undefined, { empresaId: null });

/** Lo que hizo «Cargar plantilla»: solo alta, nunca modifica lo que ya existe. */
export interface ResultadoPlantilla {
  creados: { sindicatos: number; convenios: number; categorias: number; escalas: number; conceptos: number; aplicaciones: number; parametros: number };
  yaExistian: number;
  avisos: string[];
  resumen: string;
}

// Escribe en el catálogo global (solo superadmin); el backend crea lo que falta y es idempotente.
export const cargarPlantilla = (empresaId: number) => api.post<ResultadoPlantilla>(`/empresas/${empresaId}/puesta-en-marcha/plantilla`);
