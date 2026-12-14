import { api } from "@/lib/api";

// Catálogos generales (globales): sindicatos, obras sociales, bancos, provincias, motivos de egreso y tipos de
// novedad. No dependen de una empresa activa. Ver docs/convenios-api.md.
const sinEmpresa = { empresaId: null };

export type TipoCatalogo = "sindicatos" | "obras-sociales" | "bancos" | "provincias" | "motivos-egreso" | "tipos-novedad";

export interface CampoCatalogo {
  clave: string;
  etiqueta: string;
  requerido: boolean;
  tipo: "texto" | "booleano" | "opciones" | "numero";
  opciones: string[] | null;
  max: number | null;
}
export interface MetaCatalogo {
  tipo: TipoCatalogo;
  etiqueta: string;
  pk: string;
  nombre: string;
  tieneActivo: boolean;
  conDemo: boolean;
  campos: CampoCatalogo[];
}
/** Una fila de un catálogo: sus campos varían según el catálogo. */
export type FilaCatalogo = Record<string, unknown> & { activo?: boolean; esDemo?: boolean; enUso: number };

export const metaCatalogos = () => api.get<MetaCatalogo[]>("/catalogos-generales", sinEmpresa);
export const listarCatalogo = (tipo: TipoCatalogo) => api.get<FilaCatalogo[]>(`/catalogos-generales/${tipo}`, sinEmpresa);
export const listarPaises = () => api.get<{ idpais: string; nmpais: string }[]>("/catalogos-generales/paises", sinEmpresa);
export const crearEnCatalogo = (tipo: TipoCatalogo, datos: Record<string, unknown>) => api.post<Record<string, unknown>>(`/catalogos-generales/${tipo}`, datos, sinEmpresa);
export const editarEnCatalogo = (tipo: TipoCatalogo, id: string | number, datos: Record<string, unknown>) =>
  api.put<Record<string, unknown>>(`/catalogos-generales/${tipo}/${id}`, datos, sinEmpresa);
export const cambiarEstadoCatalogo = (tipo: TipoCatalogo, id: string | number, activo: boolean) =>
  api.patch(`/catalogos-generales/${tipo}/${id}/estado`, { activo }, sinEmpresa);
export const eliminarDeCatalogo = (tipo: TipoCatalogo, id: string | number) => api.delete(`/catalogos-generales/${tipo}/${id}`, sinEmpresa);

export const ETIQUETAS_UNIDAD: Record<string, string> = { DIAS: "Días", HORAS: "Horas", CANTIDAD: "Cantidad", IMPORTE: "Importe" };
