/** Las cuentas dadas de alta solo con DNI tienen un email interno que no se muestra. */
export const emailVisible = (email: string | null | undefined) => (!email || email.toLowerCase().endsWith("@vetria-interno.invalid") ? "sin email" : email);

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

// Importes y cantidades viajan como string y se formatean como texto: pasarlos
// por Number() perdería precisión.
export function formatearDecimal(valor: string, minDecimales = 0) {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(valor);
  if (!m) return valor;
  const [, signo, entero, dec = ""] = m;
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const decimales = dec.padEnd(minDecimales, "0");
  return `${signo}${miles}${decimales ? `,${decimales}` : ""}`;
}
export const formatearImporte = (valor: string) => `$ ${formatearDecimal(valor, 2)}`;

/**
 * Lo que se tipea (`1.234,50`, `22,5`, `12.5`) al formato de la API (`1234.50`).
 * Mismo criterio que la importación: un punto seguido de 3 dígitos es de miles.
 * Vacío = null. Lo que no se entiende pasa igual y lo rechaza el backend.
 */
export function normalizarDecimal(texto: string): string | null {
  const t = texto.replace(/[$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) return t.replace(/\./g, "").replace(",", ".");
  return /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
}

/** Valor de un <input type="date"> a partir de una fecha DATE de la API. */
export const fechaParaInput = (iso: string | null | undefined) => iso?.slice(0, 10) ?? "";

/** Hoy según el reloj del usuario, como `aaaa-mm-dd`. */
export function hoyParaInput() {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}
