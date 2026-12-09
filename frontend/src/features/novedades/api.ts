import { api } from "@/lib/api";
import { formatearDecimal, formatearImporte } from "@/lib/format";
import type { TipoNovedad } from "@/features/legajos/api";

// Contrato: docs/legajos-novedades-importacion.md y backend/src/routes/presentismo.routes.ts.

export const ESTADOS_NOVEDAD = { PENDIENTE: "Pendiente", CARGADA: "Cargada", OBSERVADA: "Observada", APROBADA: "Aprobada" } as const;
export type EstadoNovedad = keyof typeof ESTADOS_NOVEDAD;
export const UNIDADES: Record<TipoNovedad["unidad"], string> = { DIAS: "días", HORAS: "horas", CANTIDAD: "cantidad", IMPORTE: "importe" };

export interface Periodo {
  idperiodo: string;
  anio: number;
  mes: number;
  tipo: string;
  fechaDesde: string;
  fechaHasta: string;
  estado: "ABIERTO" | "CERRADO";
  cerradoAt: string | null;
  novedades: Partial<Record<EstadoNovedad, number>>;
}

export const nombrePeriodo = (p: { anio: number; mes: number }) => `${String(p.mes).padStart(2, "0")}/${p.anio}`;

export interface Novedad {
  idnovedad: string;
  idperiodo: string;
  idlegajo: string;
  idtiponovedad: number;
  cantidad: string | null;
  importe: string | null;
  fechaDesde: string | null;
  fechaHasta: string | null;
  estado: EstadoNovedad;
  observacion: string | null;
  idimportacion: string | null;
  tipoNovedad: { codigo: string; nmtiponovedad: string; unidad: TipoNovedad["unidad"] };
  legajo: { nrolegajo: number; persona: { apellido: string; nombre: string } };
}

export function valorNovedad(n: Pick<Novedad, "cantidad" | "importe" | "tipoNovedad">) {
  if (n.importe !== null) return formatearImporte(n.importe);
  if (n.cantidad !== null) return `${formatearDecimal(n.cantidad)} ${n.tipoNovedad.unidad === "CANTIDAD" ? "" : UNIDADES[n.tipoNovedad.unidad]}`.trim();
  return "Sin valor";
}

export const listarPeriodos = () => api.get<Periodo[]>("/periodos");
export const abrirPeriodo = (anio: number, mes: number) => api.post<Periodo>("/periodos", { anio, mes });
export const cerrarPeriodo = (id: string) => api.post(`/periodos/${id}/cerrar`);
export const reabrirPeriodo = (id: string, motivo: string) => api.post(`/periodos/${id}/reabrir`, { motivo });

export function listarNovedades(filtro: { idperiodo: string; estado?: string; idtiponovedad?: string; pagina: number; limite: number }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtro)) if (v && v !== "todos") q.set(k, String(v));
  return api.get<{ total: number; pagina: number; limite: number; items: Novedad[] }>(`/novedades?${q}`);
}

export interface DatosNovedad {
  idtiponovedad: number;
  cantidad: string | null;
  importe: string | null;
  fechaDesde: string | null;
  fechaHasta: string | null;
  observacion: string | null;
  estado?: "PENDIENTE" | "CARGADA";
}

export const crearNovedad = (datos: DatosNovedad & { idperiodo: string; idlegajo: string }) => api.post("/novedades", datos);
export const editarNovedad = (id: string, datos: DatosNovedad) => api.put(`/novedades/${id}`, datos);
export const eliminarNovedad = (id: string) => api.delete(`/novedades/${id}`);
export const cambiarEstado = (ids: string[], estado: "CARGADA" | "OBSERVADA" | "APROBADA", observacion?: string) =>
  api.post<{ actualizadas: number }>("/novedades/estado", { ids, estado, ...(observacion ? { observacion } : {}) });
