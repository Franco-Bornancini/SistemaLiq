import { api } from "@/lib/api";

// Contrato en docs/asistente.md. Nada se guarda en el navegador: el historial vive en memoria del panel.

export interface EstadoAsistente {
  disponible: boolean;
  motivo: string | null;
  mensajesHoy: number;
  limiteMensajesDia: number | null;
  mensajesRestantes: number | null;
}

export interface UsoAsistente {
  mensajesHoy: number;
  limiteMensajesDia: number | null;
  mensajesRestantes: number | null;
}

export interface TurnoHistorial {
  rol: "usuario" | "asistente";
  texto: string;
}

export interface ContextoAsistente {
  idliquidacion?: string;
  idliquidacionlegajo?: string;
  idperiodo?: string;
}

export interface RespuestaAsistente {
  respuesta: string;
  asistidoPorIA: true;
  herramientas: { nombre: string; ok: boolean }[];
  uso: UsoAsistente;
}

export const obtenerEstado = () => api.get<EstadoAsistente>("/asistente/estado");

export const enviarMensaje = (body: { mensaje: string; pantalla: string; contexto?: ContextoAsistente; historial?: TurnoHistorial[] }) =>
  api.post<RespuestaAsistente>("/asistente/mensajes", body);
