// Tipos de las definiciones de catálogo que cargan los scripts (scripts/carga-comun.ts) y la plantilla de la puesta en marcha.

export type Param = { clave: string; tipoValor: "IMPORTE" | "PORCENTAJE" | "CANTIDAD" | "BOOLEANO"; valorNumerico: string };
export type TipoConcepto = "REMUNERATIVO" | "NO_REMUNERATIVO" | "APORTE" | "CONTRIBUCION" | "DESCUENTO" | "INFORMATIVO";
export interface DefConcepto {
  codigo: string;
  nombre: string;
  tipo: TipoConcepto;
  formula: string;
  formulaCantidad?: string;
  condicion?: string;
  orden: number;
  bases: string[];
  parametros: Param[];
  activo: boolean;
  imprime?: boolean; // por defecto: verdadero salvo CONTRIBUCION
  observaciones: string;
}
export interface DefParametroLegal { clave: string; descripcion: string; tipoValor: "IMPORTE" | "PORCENTAJE" | "CANTIDAD"; valor: string; fuente: string }
