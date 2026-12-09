export function iniciales(nombreCompleto: string | null | undefined, nmusuario: string) {
  const partes = (nombreCompleto || nmusuario).trim().split(/[\s.]+/).filter(Boolean);
  return ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase();
}

const fechaHora = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" });
export const formatearFechaHora = (iso: string) => fechaHora.format(new Date(iso));

// Las fechas sin hora (columnas DATE) llegan como medianoche UTC: se muestran en UTC.
const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeZone: "UTC" });
export const formatearFecha = (iso: string) => fecha.format(new Date(iso));

export function formatearCuit(cuit: string) {
  return /^\d{11}$/.test(cuit) ? `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}` : cuit;
}
