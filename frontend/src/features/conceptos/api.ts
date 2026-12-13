import { api } from "@/lib/api";
import type { ParametroConcepto } from "@/features/convenios/api";

// Conceptos de liquidación y sus versiones. Ver docs/convenios-api.md y docs/motor.md.

export type Alcance = "SISTEMA" | "CONVENIO" | "EMPRESA";
export const ALCANCES: Record<Alcance, string> = { SISTEMA: "Sistema", CONVENIO: "Convenio", EMPRESA: "Empresa" };
export const AYUDA_ALCANCE: Record<Alcance, string> = {
  SISTEMA: "Lo comparten todas las empresas. No se liquida hasta agregarlo a un convenio.",
  CONVENIO: "Es de un convenio y entra solo en las liquidaciones de sus legajos.",
  EMPRESA: "Es propio de esta empresa y entra solo en sus liquidaciones.",
};

export type TipoConcepto = "REMUNERATIVO" | "NO_REMUNERATIVO" | "DESCUENTO" | "APORTE" | "CONTRIBUCION" | "INFORMATIVO";
export const TIPOS_CONCEPTO: Record<TipoConcepto, { singular: string; plural: string }> = {
  REMUNERATIVO: { singular: "Remunerativo", plural: "Remunerativos" },
  NO_REMUNERATIVO: { singular: "No remunerativo", plural: "No remunerativos" },
  DESCUENTO: { singular: "Deducción", plural: "Deducciones" },
  APORTE: { singular: "Aporte", plural: "Aportes" },
  CONTRIBUCION: { singular: "Contribución", plural: "Contribuciones" },
  INFORMATIVO: { singular: "Informativo", plural: "Informativos" },
};
export const ORDEN_TIPOS = Object.keys(TIPOS_CONCEPTO) as TipoConcepto[];

export type ModoRedondeo = "NINGUNO" | "MATEMATICO" | "BANCARIO" | "ARRIBA" | "ABAJO";
export const MODOS_REDONDEO: Record<ModoRedondeo, string> = {
  NINGUNO: "Sin redondear",
  MATEMATICO: "Matemático (0,5 sube)",
  BANCARIO: "Bancario (al par más cercano)",
  ARRIBA: "Hacia arriba",
  ABAJO: "Hacia abajo",
};

export interface VersionConcepto {
  idconceptoversion: string;
  idconcepto: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  descripcion: string;
  tipo: TipoConcepto;
  formula: string;
  formulaCantidad: string | null;
  condicion: string | null;
  ordenCalculo: number;
  imprimeRecibo: boolean;
  modoRedondeo: ModoRedondeo;
  decimalesRedondeo: number;
  observaciones: string | null;
  bases: { base: string; signo: 1 | -1 }[];
  dependencias: { idconcepto: string; codigo: string; nmconcepto: string }[];
  advertencias?: string[];
}

export interface Concepto {
  idconcepto: string;
  alcance: Alcance;
  idconvenio: number | null;
  idempresa: number | null;
  codigo: string;
  nmconcepto: string;
  activo: boolean;
  esDemo: boolean;
}
export interface ConceptoListado extends Concepto {
  versionVigente: VersionConcepto | null;
  sobrescrituraVigente: Sobrescritura | null;
}

export interface Sobrescritura {
  idempresaconcepto: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
  activo: boolean;
  formula: string | null;
  descripcion: string | null;
  parametros: ParametroConcepto[];
}
export interface ConceptoDetalle extends Concepto {
  versiones: VersionConcepto[];
  sobrescrituras: Sobrescritura[];
  convenios: {
    idconvenioconcepto: string;
    vigenteDesde: string;
    vigenteHasta: string | null;
    convenio: { idconvenio: number; codigo: string; nmconvenio: string };
    parametros: ParametroConcepto[];
  }[];
}

export const listarConceptos = () => api.get<ConceptoListado[]>("/conceptos");
export const obtenerConcepto = (id: string) => api.get<ConceptoDetalle>(`/conceptos/${id}`);
export const crearConcepto = (d: { alcance: Alcance; idconvenio?: number | null; codigo: string; nmconcepto: string; activo?: boolean }) =>
  api.post<ConceptoDetalle & { advertencias?: string[] }>("/conceptos", d);
export const editarConcepto = (id: string, d: { nmconcepto: string; activo: boolean }) => api.put<Concepto>(`/conceptos/${id}`, d);
export const eliminarConcepto = (id: string) => api.delete(`/conceptos/${id}`);

export interface DatosVersion {
  vigenteHasta: string | null;
  descripcion: string;
  tipo: TipoConcepto;
  formula: string;
  formulaCantidad: string | null;
  condicion: string | null;
  ordenCalculo: number;
  imprimeRecibo: boolean;
  modoRedondeo: ModoRedondeo;
  decimalesRedondeo: number;
  observaciones: string | null;
  bases: { base: string; signo: 1 | -1 }[];
  dependencias: string[];
}
export const crearVersion = (id: string, d: DatosVersion & { vigenteDesde: string }) => api.post<VersionConcepto>(`/conceptos/${id}/versiones`, d);
export const editarVersion = (id: string, idv: string, d: DatosVersion) => api.put<VersionConcepto>(`/conceptos/${id}/versiones/${idv}`, d);
export const eliminarVersion = (id: string, idv: string) => api.delete(`/conceptos/${id}/versiones/${idv}`);

export interface ResultadoValidacion {
  valida: boolean;
  errores: { campo: string; mensaje: string }[];
  variables: string[];
  advertencias: string[];
}
export const validarFormula = (d: { alcance: Alcance; idconvenio?: number | null; codigo?: string; formula?: string | null; formulaCantidad?: string | null; condicion?: string | null }) =>
  api.post<ResultadoValidacion>("/conceptos/validar-formula", d);

export interface AyudaFormulas {
  funciones: { nombre: string; min: number; max: number | null }[];
  variables: { nombre: string; tipo: string; descripcion: string }[];
  prefijos: string[];
  operadores: string[];
  bases: { idbase: string; codigo: string; nmbase: string }[];
  conceptos: { idconcepto: string; codigo: string; nmconcepto: string; alcance: Alcance; idconvenio: number | null }[];
}
export const ayudaFormulas = () => api.get<AyudaFormulas>("/conceptos/ayuda-formulas");

// Sobrescrituras de la empresa sobre un concepto. Cada tramo es completo: lo que no se manda queda vacío
// y `parametros` reemplaza la lista. Valida la fórmula y devuelve `advertencias`.
export interface DatosSobrescritura {
  vigenteHasta: string | null;
  activo: boolean;
  formula: string | null;
  descripcion: string | null;
  parametros: { clave: string; tipoValor: ParametroConcepto["tipoValor"]; valorNumerico: string }[];
}
export type RespuestaSobrescritura = Sobrescritura & { advertencias?: string[] };
export const crearSobrescritura = (id: string, d: DatosSobrescritura & { vigenteDesde: string }) => api.post<RespuestaSobrescritura>(`/conceptos/${id}/sobrescrituras`, d);
export const editarSobrescritura = (id: string, ids: string, d: DatosSobrescritura) => api.put<RespuestaSobrescritura>(`/conceptos/${id}/sobrescrituras/${ids}`, d);
export const eliminarSobrescritura = (id: string, ids: string) => api.delete(`/conceptos/${id}/sobrescrituras/${ids}`);
