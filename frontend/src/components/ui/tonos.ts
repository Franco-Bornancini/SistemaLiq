// Tonos de estado del sistema visual. Siempre se muestran con ícono + texto:
// el color solo no alcanza.
export type TonoEstado = "ok" | "aviso" | "mal" | "info" | "neutro";

export const TONO_CLASES: Record<TonoEstado, { fondo: string; texto: string; borde: string }> = {
  ok: { fondo: "bg-ok-bg", texto: "text-ok", borde: "border-ok/30" },
  aviso: { fondo: "bg-warn-bg", texto: "text-warn", borde: "border-warn-bd" },
  mal: { fondo: "bg-bad-bg", texto: "text-bad", borde: "border-bad/30" },
  info: { fondo: "bg-info-bg", texto: "text-info", borde: "border-info/30" },
  neutro: { fondo: "bg-neutral-bg", texto: "text-neutral", borde: "border-neutral/30" },
};

// Los mapas de estilos que ya tiene cada módulo (ESTADO_*_ESTILO) son
// cadenas de clases; de ahí se deduce el tono para no tocar cada mapa.
export function tonoDesdeEstilo(estilo: string | undefined): TonoEstado {
  if (!estilo) return "neutro";
  if (estilo.includes("destructive") || estilo.includes("status-bad")) return "mal";
  if (estilo.includes("text-warning") || estilo.includes("text-warn")) return "aviso";
  if (estilo.includes("status-active") || estilo.includes("text-ok")) return "ok";
  if (estilo.includes("chip-text") || estilo.includes("brand-primary") || estilo.includes("text-info")) return "info";
  return "neutro";
}
