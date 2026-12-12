import { api } from "@/lib/api";
import type { TipoValor } from "@/features/convenios/valores";

// Parámetros legales: globales, con historial por clave. Ver docs/convenios-api.md.

export interface ParametroLegal {
  idparametro: string;
  clave: string;
  descripcion: string | null;
  tipoValor: TipoValor;
  valorNumerico: string | null;
  valorTexto: string | null;
  vigenteDesde: string;
  vigenteHasta: string | null;
  fuente: string | null;
  esDemo: boolean;
}

export const listarParametros = () => api.get<ParametroLegal[]>("/parametros-legales");

export interface DatosParametro {
  tipoValor: TipoValor;
  valorNumerico?: string | null;
  valorTexto?: string | null;
  descripcion?: string | null;
  fuente?: string | null;
  vigenteHasta?: string | null;
}
export const crearParametro = (d: DatosParametro & { clave: string; vigenteDesde: string }) => api.post<ParametroLegal>("/parametros-legales", d);
export const editarParametro = (id: string, d: DatosParametro) => api.put<ParametroLegal>(`/parametros-legales/${id}`, d);
export const eliminarParametro = (id: string) => api.delete(`/parametros-legales/${id}`);
