import { api } from "@/lib/api";
import type { TipoValor } from "./valores";

// Convenios, categorías, escalas y conceptos del convenio. Ver docs/convenios-api.md.
// Lo global (convenios, categorías, escalas) lo escribe solo el superadmin.

export interface Convenio {
  idconvenio: number;
  codigo: string;
  nmconvenio: string;
  rubro: string | null;
  idsindicato: number | null;
  activo: boolean;
  esDemo: boolean;
  sindicato: { idsindicato: number; nmsindicato: string } | null;
}
export interface ConvenioListado extends Convenio {
  cantidadCategorias: number;
}

export type TipoRemuneracionEscala = "MENSUAL" | "JORNAL" | "HORA";
export const TIPOS_ESCALA: Record<TipoRemuneracionEscala, string> = { MENSUAL: "Mensual", JORNAL: "Jornal", HORA: "Por hora" };

export interface EscalaValor {
  idescalavalor: string;
  clave: string;
  descripcion: string | null;
  tipoValor: Exclude<TipoValor, "TEXTO">;
  valor: string;
}
export interface Escala {
  idescala: string;
  idcategoria: number;
  vigenteDesde: string;
  vigenteHasta: string | null;
  basico: string;
  tipoValor: TipoRemuneracionEscala;
  origen: string | null;
  esDemo: boolean;
  valores: EscalaValor[];
}

export interface Categoria {
  idcategoria: number;
  idconvenio: number;
  codigo: string;
  nmcategoria: string;
  orden: number;
  activa: boolean;
  escalaVigente: Escala | null;
}
export interface ConvenioDetalle extends Convenio {
  categorias: Categoria[];
}

export interface ParametroConcepto {
  clave: string;
  tipoValor: Exclude<TipoValor, "TEXTO">;
  valorNumerico: string | null;
}
export interface ConceptoDeConvenio {
  idconvenioconcepto: string;
  idconvenio: number;
  idconcepto: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  concepto: { idconcepto: string; codigo: string; nmconcepto: string; alcance: "SISTEMA" | "CONVENIO" | "EMPRESA"; activo: boolean };
  parametros: ParametroConcepto[];
}

export const listarConvenios = () => api.get<ConvenioListado[]>("/convenios");
export const obtenerConvenio = (id: number | string, fecha?: string) => api.get<ConvenioDetalle>(`/convenios/${id}${fecha ? `?fecha=${fecha}` : ""}`);
export interface DatosConvenio {
  codigo: string;
  nmconvenio: string;
  rubro?: string | null;
  idsindicato?: number | null;
  activo?: boolean;
}
export const crearConvenio = (d: DatosConvenio) => api.post<Convenio>("/convenios", d);
export const editarConvenio = (id: number, d: DatosConvenio) => api.put<Convenio>(`/convenios/${id}`, d);
export const eliminarConvenio = (id: number) => api.delete(`/convenios/${id}`);

export interface DatosCategoria {
  codigo: string;
  nmcategoria: string;
  orden?: number;
  activa?: boolean;
}
export const crearCategoria = (idconvenio: number, d: DatosCategoria) => api.post(`/convenios/${idconvenio}/categorias`, d);
export const editarCategoria = (idconvenio: number, id: number, d: DatosCategoria) => api.put(`/convenios/${idconvenio}/categorias/${id}`, d);
export const eliminarCategoria = (idconvenio: number, id: number) => api.delete(`/convenios/${idconvenio}/categorias/${id}`);

const rutaEscalas = (idconvenio: number, idcategoria: number) => `/convenios/${idconvenio}/categorias/${idcategoria}/escalas`;
export interface DatosEscala {
  vigenteHasta?: string | null;
  basico: string;
  tipoValor: TipoRemuneracionEscala;
  origen?: string | null;
  valores: { clave: string; descripcion?: string | null; tipoValor: EscalaValor["tipoValor"]; valor: string }[];
}
export const listarEscalas = (idconvenio: number, idcategoria: number) => api.get<Escala[]>(rutaEscalas(idconvenio, idcategoria));
export const crearEscala = (idconvenio: number, idcategoria: number, d: DatosEscala & { vigenteDesde: string }) =>
  api.post<Escala>(rutaEscalas(idconvenio, idcategoria), d);
export const editarEscala = (idconvenio: number, idcategoria: number, id: string, d: DatosEscala) =>
  api.put<Escala>(`${rutaEscalas(idconvenio, idcategoria)}/${id}`, d);
export const eliminarEscala = (idconvenio: number, idcategoria: number, id: string) => api.delete(`${rutaEscalas(idconvenio, idcategoria)}/${id}`);

export const listarConceptosDeConvenio = (idconvenio: number) => api.get<ConceptoDeConvenio[]>(`/convenios/${idconvenio}/conceptos`);

// Conceptos que aplica un convenio (solo los escribe el superadmin).
export interface ParametroEnvio {
  clave: string;
  tipoValor: ParametroConcepto["tipoValor"];
  valorNumerico: string;
}
export const agregarConceptoAConvenio = (idconvenio: number | string, d: { idconcepto: string; vigenteDesde: string; vigenteHasta?: string | null; parametros?: ParametroEnvio[] }) =>
  api.post<ConceptoDeConvenio>(`/convenios/${idconvenio}/conceptos`, d);
export const editarConceptoDeConvenio = (idconvenio: number | string, id: string, d: { vigenteHasta?: string | null; parametros: ParametroEnvio[] }) =>
  api.put<ConceptoDeConvenio>(`/convenios/${idconvenio}/conceptos/${id}`, d);
export const quitarConceptoDeConvenio = (idconvenio: number | string, id: string) => api.delete(`/convenios/${idconvenio}/conceptos/${id}`);
