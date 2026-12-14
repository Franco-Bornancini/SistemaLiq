import { api } from "@/lib/api";

export interface PeriodoTablero {
  anio: number;
  mes: number;
}
export interface EmpresaTablero {
  idempresa: number;
  nmempresa: string;
  nmgrupo: string;
}

/**
 * Tablero de inicio del equipo. Un widget en `null` = el miembro no tiene el módulo que lo respalda:
 * se OCULTA. Los importes viajan como texto (no pasarlos por Number para mostrarlos).
 */
export interface Tablero {
  generadoAt: string;
  empresas: { activas: number; suspendidas: number; tercerizadas: number; autogestion: number };
  legajos: { activos: number; porEmpresa: (EmpresaTablero & { activos: number })[] } | null;
  liquidaciones: { abiertas: number; conError: number; porPeriodo: (PeriodoTablero & { cerradas: number; abiertas: number })[] } | null;
  costo: { porPeriodo: (PeriodoTablero & { bruto: string; contribuciones: string; costoTotal: string })[] } | null;
  novedades: { sinAprobar: number; porEstado: { estado: string; cantidad: number }[]; porEmpresa: (EmpresaTablero & { cantidad: number })[] } | null;
  atencion: (EmpresaTablero & { conError: number; novedadesSinAprobar: number; sinLiquidarAlDia: boolean })[];
}

// No depende de una empresa activa.
export const obtenerTablero = () => api.get<Tablero>("/tablero", { empresaId: null });
