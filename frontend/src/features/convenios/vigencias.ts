import { formatearFecha, hoyParaInput } from "@/lib/format";

// Vigencias: extremos inclusive y `vigenteHasta: null` = sin fin. Las fechas DATE
// llegan como medianoche UTC: se comparan como texto aaaa-mm-dd, sin pasar por Date.

export type EstadoVigencia = "vigente" | "futura" | "vencida";

export function estadoVigencia(desde: string, hasta: string | null, fecha: string = hoyParaInput()): EstadoVigencia {
  if (desde.slice(0, 10) > fecha) return "futura";
  if (hasta && hasta.slice(0, 10) < fecha) return "vencida";
  return "vigente";
}

export const textoRango = (desde: string, hasta: string | null) => `${formatearFecha(desde)} → ${hasta ? formatearFecha(hasta) : "sin fin"}`;
