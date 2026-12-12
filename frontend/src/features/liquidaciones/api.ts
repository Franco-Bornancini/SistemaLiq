import { ApiError, api } from "@/lib/api";
import type { TonoEstado } from "@/components/ui/estado-badge";

// Contrato: docs/liquidacion.md y backend/src/routes/liquidaciones.routes.ts.
// Importes y cantidades llegan como string: nunca pasarlos por Number().

export type EstadoLiquidacion = "PRELIQUIDADA" | "CERRADA" | "REABIERTA" | "ANULADA";
export type EstadoLegajoLiquidado = "CALCULADO" | "CON_ERROR" | "EXCLUIDO";
export type TipoLiquidacion = "ORDINARIA" | "COMPLEMENTARIA" | "SAC" | "VACACIONES" | "FINAL" | "RETROACTIVO";
export type TipoItem = "REMUNERATIVO" | "NO_REMUNERATIVO" | "DESCUENTO" | "APORTE" | "CONTRIBUCION" | "INFORMATIVO";

export const ESTADOS_LIQUIDACION: Record<EstadoLiquidacion, { texto: string; tono: TonoEstado }> = {
  PRELIQUIDADA: { texto: "Preliquidada", tono: "info" },
  CERRADA: { texto: "Cerrada", tono: "ok" },
  REABIERTA: { texto: "Reabierta", tono: "aviso" },
  ANULADA: { texto: "Anulada", tono: "neutro" },
};

export const ESTADOS_LEGAJO: Record<EstadoLegajoLiquidado, { texto: string; tono: TonoEstado }> = {
  CALCULADO: { texto: "Calculado", tono: "ok" },
  CON_ERROR: { texto: "Con error", tono: "mal" },
  EXCLUIDO: { texto: "Excluido", tono: "neutro" },
};

export const TIPOS_LIQUIDACION: Record<TipoLiquidacion, string> = {
  ORDINARIA: "Ordinaria mensual",
  COMPLEMENTARIA: "Complementaria",
  SAC: "SAC (aguinaldo)",
  VACACIONES: "Vacaciones",
  FINAL: "Liquidación final",
  RETROACTIVO: "Retroactivo",
};

/** Hoy el backend solo liquida la ordinaria; el resto responde 400. */
export const TIPOS_IMPLEMENTADOS: TipoLiquidacion[] = ["ORDINARIA"];
export const MOTIVO_TIPO_NO_DISPONIBLE =
  "Todavía no está disponible: hay que definir qué novedades y conceptos entran en una segunda liquidación del mismo período. Por ahora se liquida la ordinaria mensual.";

export const TIPOS_ITEM: Record<TipoItem, string> = {
  REMUNERATIVO: "Remunerativo",
  NO_REMUNERATIVO: "No remunerativo",
  DESCUENTO: "Descuento",
  APORTE: "Aporte",
  CONTRIBUCION: "Contribución",
  INFORMATIVO: "Informativo",
};

export interface LiquidacionResumen {
  idliquidacion: string;
  idperiodo: string;
  tipo: TipoLiquidacion;
  nro: number;
  descripcion: string | null;
  estado: EstadoLiquidacion;
  fechaPago: string | null;
  fechaReglas: string;
  calculadaAt: string | null;
  cerradaAt: string | null;
  versionMotor: string | null;
  hashReglas: string | null;
  periodo: { anio: number; mes: number };
}

export interface Totales {
  remunerativo: string;
  noRemunerativo: string;
  descuentos: string;
  neto: string;
  contribuciones: string;
}

export interface LiquidacionDetalle extends Omit<LiquidacionResumen, "periodo"> {
  periodo: { idperiodo: string; anio: number; mes: number; estado: "ABIERTO" | "CERRADO"; fechaDesde: string; fechaHasta: string };
  tieneSnapshot: boolean;
  /** Cantidad de legajos por estado. */
  legajos: Partial<Record<EstadoLegajoLiquidado, number>>;
  totales: Totales;
  costoLaboral: string;
}

export interface ErrorLegajo {
  codigo: string;
  mensaje: string;
  detalle?: unknown;
}

export interface ReciboRef {
  numero: number;
  estado: "GENERADO" | "ANULADO" | string;
}

export interface LegajoLiquidado {
  idliquidacionlegajo: string;
  idlegajo: string;
  nrolegajo: number;
  apellidoNombre: string;
  cuil: string;
  estado: EstadoLegajoLiquidado;
  errores: ErrorLegajo[] | null;
  totalRemunerativo: string;
  totalNoRemunerativo: string;
  totalDescuentos: string;
  neto: string;
  totalContribuciones: string;
  recibo: ReciboRef | null;
}

export interface ItemLiquidado {
  idliquidacionitem?: string;
  codigo: string;
  descripcion: string;
  tipo: TipoItem;
  imprimeRecibo: boolean;
  orden: number;
  cantidad: string | null;
  base: string | null;
  importe: string;
  importeSinRedondeo: string;
  formula: string | null;
  entradas: Record<string, string> | null;
  bases: { base: string; signo: number }[] | null;
}

export interface LegajoLiquidadoDetalle extends LegajoLiquidado {
  entradas: Record<string, string> | null;
  condicionesSnapshot: Record<string, unknown> | null;
  items: ItemLiquidado[];
  bases: { codigoBase: string; importe: string }[];
}

export type TipoAlerta = "VARIACION" | "NUEVO" | "SIN_ANTERIOR_NETO" | "NO_LIQUIDADO";

export interface FilaComparacion {
  idlegajo: string;
  nrolegajo: number;
  apellidoNombre: string;
  netoActual: string | null;
  netoAnterior: string | null;
  variacion: string | null;
  alerta: TipoAlerta | null;
}

export interface Comparacion {
  umbral: string;
  anterior: { idliquidacion: string; anio: number; mes: number } | null;
  alertas: number;
  filas: FilaComparacion[];
}

export interface ResultadoCalculo {
  idliquidacion: string;
  legajos: Partial<Record<EstadoLegajoLiquidado, number>>;
  netoTotal: string;
}

export interface ResultadoCierre {
  legajos: number;
  omitidosConError: number;
  recibosNuevos: number;
  recibosReemitidos: number;
}

export interface ResumenReporte {
  idliquidacion: string;
  estado: EstadoLiquidacion;
  legajos: number;
  totales: Totales & { costoLaboral: string };
  porConcepto: { codigo: string; descripcion: string; tipo: TipoItem; legajos: number; total: string }[];
  porCentroCosto: ({ centroCosto: string; legajos: number; costoLaboral: string } & Totales)[];
}

export const listarLiquidaciones = (idperiodo?: string) =>
  api.get<LiquidacionResumen[]>(`/liquidaciones${idperiodo ? `?idperiodo=${encodeURIComponent(idperiodo)}` : ""}`);

export interface NuevaLiquidacion {
  idperiodo: string;
  tipo: TipoLiquidacion;
  fechaPago?: string;
  fechaReglas?: string;
  descripcion?: string;
}
export const crearLiquidacion = (datos: NuevaLiquidacion) => api.post<LiquidacionResumen>("/liquidaciones", datos);
export const obtenerLiquidacion = (id: string) => api.get<LiquidacionDetalle>(`/liquidaciones/${id}`);
export const calcularLiquidacion = (id: string) => api.post<ResultadoCalculo>(`/liquidaciones/${id}/calcular`);
export const cerrarLiquidacion = (id: string, omitirConError: boolean) =>
  api.post<ResultadoCierre>(`/liquidaciones/${id}/cerrar`, omitirConError ? { omitirConError: true } : {});
export const reabrirLiquidacion = (id: string, motivo: string) => api.post(`/liquidaciones/${id}/reabrir`, { motivo });
export const anularLiquidacion = (id: string, motivo: string) => api.post(`/liquidaciones/${id}/anular`, { motivo });

export function listarLegajosLiquidados(id: string, f: { q: string; estado: string; pagina: number; limite: number }) {
  const q = new URLSearchParams({ pagina: String(f.pagina), limite: String(f.limite) });
  if (f.q) q.set("q", f.q);
  if (f.estado !== "todos") q.set("estado", f.estado);
  return api.get<{ total: number; pagina: number; limite: number; items: LegajoLiquidado[] }>(`/liquidaciones/${id}/legajos?${q}`);
}
export const detalleLegajoLiquidado = (id: string, idll: string) => api.get<LegajoLiquidadoDetalle>(`/liquidaciones/${id}/legajos/${idll}`);
export const compararConAnterior = (id: string, umbral: string) => api.get<Comparacion>(`/liquidaciones/${id}/comparacion?umbral=${encodeURIComponent(umbral)}`);
export const resumenReporte = (id: string) => api.get<ResumenReporte>(`/liquidaciones/${id}/resumen`);

export const nombreLiquidacion = (l: Pick<LiquidacionResumen, "tipo" | "nro" | "periodo">) =>
  `${TIPOS_LIQUIDACION[l.tipo]} ${String(l.periodo.mes).padStart(2, "0")}/${l.periodo.anio} · nº ${l.nro}`;

// --- Descargas: el archivo vive solo en memoria ---------------------------------------------

/**
 * Baja un archivo con la sesión (cookies) y lo entrega al navegador sin guardarlo:
 * es un Blob en memoria, sin caché HTTP (el backend responde no-store) ni service worker.
 */
export async function descargarArchivo(path: string, nombre: string) {
  const blob = await api.descargar(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Se libera enseguida: el navegador ya tomó el archivo.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const descargarReciboPdf = (id: string, idll: string, numero: number) =>
  descargarArchivo(`/liquidaciones/${id}/legajos/${idll}/recibo.pdf`, `recibo-${String(numero).padStart(8, "0")}.pdf`);
export const descargarRecibosLote = (id: string, periodo: { anio: number; mes: number }) =>
  descargarArchivo(`/liquidaciones/${id}/recibos.pdf`, `recibos-${periodo.anio}-${String(periodo.mes).padStart(2, "0")}.pdf`);
export const descargarExcel = (id: string, periodo: { anio: number; mes: number }, nro: number) =>
  descargarArchivo(`/liquidaciones/${id}/exportar.xlsx`, `liquidacion-${periodo.anio}-${String(periodo.mes).padStart(2, "0")}-${nro}.xlsx`);

/** El 409 del cierre cuando algo cambió después de calcular. */
export const esConflictoDeDatos = (err: unknown) => err instanceof ApiError && err.status === 409 && /volv[eé] a calcular|cambiaron/i.test(err.message);
