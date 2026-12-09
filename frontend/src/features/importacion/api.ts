import { api } from "@/lib/api";
import type { TonoEstado } from "@/components/ui/tonos";

// Contrato: docs/legajos-novedades-importacion.md y backend/src/routes/importaciones.routes.ts.

export const IDENTIFICADORES = { nrolegajo: "Número de legajo", cuil: "CUIL", dni: "DNI" } as const;
export type Identificador = keyof typeof IDENTIFICADORES;

export interface Reglas {
  legajoPor: Identificador;
  columnaLegajo: string;
  columnas: { encabezado: string; tipo: string }[];
  columnaDesde?: string | null;
  columnaHasta?: string | null;
}

export interface Mapeo {
  idimportacionmapeo: string;
  nmmapeo: string;
  formato: "XLSX" | "CSV";
  hoja: string | null;
  filaEncabezado: number;
  /** JSON libre en la base: puede no tener la forma actual (ver `reglasDe`). */
  mapeo: unknown;
}

/** null si el mapeo guardado no tiene la forma que entiende el importador. */
export function reglasDe(m: Mapeo): Reglas | null {
  const r = m.mapeo as Partial<Reglas> | null;
  return r && typeof r.columnaLegajo === "string" && Array.isArray(r.columnas) && r.legajoPor ? (r as Reglas) : null;
}

export const ESTADOS_IMPORTACION: Record<string, string> = {
  PROCESANDO: "Procesando",
  VISTA_PREVIA: "Sin confirmar",
  CONFIRMADA: "Confirmada",
  DESHECHA: "Anulada",
  ERROR: "Con error",
};

export const TONOS_IMPORTACION: Record<string, TonoEstado> = { VISTA_PREVIA: "aviso", CONFIRMADA: "ok", DESHECHA: "neutro", ERROR: "mal", PROCESANDO: "info" };

export interface Importacion {
  idimportacion: string;
  idperiodo: string;
  nmarchivo: string;
  estado: string;
  filasTotal: number;
  filasOk: number;
  filasObservadas: number;
  filasError: number;
  confirmadaAt: string | null;
  deshechaAt: string | null;
  createdAt: string;
  usuario?: { nombreCompleto: string | null; nmusuario: string } | null;
}

export interface ErrorFila {
  idimportacionerror: string;
  fila: number;
  columna: string | null;
  severidad: "ERROR" | "ADVERTENCIA";
  codigo: string;
  mensaje: string;
  valor: string | null;
}

export type DetalleImportacion = Importacion & { errores: { total: number; items: ErrorFila[] } };

export const listarMapeos = () => api.get<Mapeo[]>("/importacion-mapeos");
export const guardarMapeo = (datos: { nmmapeo: string; formato: "XLSX" | "CSV"; hoja: string | null; filaEncabezado: number; mapeo: Reglas }, id?: string) =>
  id ? api.put(`/importacion-mapeos/${id}`, datos) : api.post("/importacion-mapeos", datos);
export const eliminarMapeo = (id: string) => api.delete(`/importacion-mapeos/${id}`);

export const listarImportaciones = () => api.get<Importacion[]>("/importaciones");
export const obtenerImportacion = (id: string, severidad: "ERROR" | "ADVERTENCIA", pagina: number) =>
  api.get<DetalleImportacion>(`/importaciones/${id}?severidad=${severidad}&pagina=${pagina}`);

export function subirPlanilla(archivo: File, idperiodo: string, idmapeo: string) {
  const datos = new FormData();
  // Los campos van antes que el archivo.
  datos.set("idperiodo", idperiodo);
  datos.set("idmapeo", idmapeo);
  datos.set("archivo", archivo);
  return api.upload<{ idimportacion: string; novedadesAImportar: number }>("/importaciones", datos);
}
export const confirmarImportacion = (id: string, omitirErrores: boolean) =>
  api.post<{ novedadesCreadas: number; observadas: number; filasOmitidas: number }>(`/importaciones/${id}/confirmar`, { omitirErrores });
export const descartarImportacion = (id: string) => api.post(`/importaciones/${id}/descartar`);
export const deshacerImportacion = (id: string) => api.post<{ novedadesBorradas: number }>(`/importaciones/${id}/deshacer`);
