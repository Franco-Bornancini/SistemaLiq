// Parseo de celdas de planillas (Excel / CSV) con las convenciones de Argentina.
// Funciones puras: no tocan la base.

export class ErrorCelda extends Error {
  constructor(
    message: string,
    public codigo: string
  ) {
    super(message);
  }
}

// Número de una celda. Acepta un número de Excel o un texto en formato argentino:
//   "22"  "22,5"  "1.234,50"  "1.234"  "12.5"  "$ 1.500,00"
// Regla de los puntos: con coma presente, el punto es separador de miles; sin coma, un
// punto seguido de EXACTAMENTE 3 dígitos es miles ("1.500" = 1500) y en otro caso es
// decimal ("12.5", "12.25"). Vacío devuelve null.
export function parsearNumero(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new ErrorCelda("Número inválido", "VALOR_INVALIDO");
    return normalizarDecimal(String(v));
  }
  let t = String(v).trim().replace(/\s+/g, "").replace(/^\$/, "");
  if (t === "") return null;
  if (!/^-?[\d.,]+$/.test(t)) throw new ErrorCelda(`"${String(v).trim()}" no es un número`, "VALOR_INVALIDO");
  const tieneComa = t.includes(",");
  const puntos = (t.match(/\./g) ?? []).length;
  if (tieneComa) {
    if ((t.match(/,/g) ?? []).length > 1) throw new ErrorCelda(`"${t}" tiene más de una coma decimal`, "VALOR_INVALIDO");
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (puntos > 1) {
    if (!/^-?\d{1,3}(\.\d{3})+$/.test(t)) throw new ErrorCelda(`"${t}" no es un número válido`, "VALOR_INVALIDO");
    t = t.replace(/\./g, "");
  } else if (puntos === 1 && /^-?\d{1,3}\.\d{3}$/.test(t)) {
    t = t.replace(".", "");
  }
  return normalizarDecimal(t);
}

// Texto decimal canónico sin notación científica ni ceros de sobra ("22.50" -> "22.5").
function normalizarDecimal(t: string): string {
  if (/e/i.test(t)) {
    const n = Number(t);
    if (!Number.isFinite(n)) throw new ErrorCelda("Número inválido", "VALOR_INVALIDO");
    t = n.toFixed(6);
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new ErrorCelda(`"${t}" no es un número válido`, "VALOR_INVALIDO");
  const neg = t.startsWith("-");
  const [ent, dec = ""] = t.replace("-", "").split(".");
  const limpio = `${ent.replace(/^0+(?=\d)/, "")}${dec.replace(/0+$/, "") ? "." + dec.replace(/0+$/, "") : ""}`;
  return neg && Number(limpio) !== 0 ? `-${limpio}` : limpio;
}

// Fecha de una celda: Date de Excel, serial, "2026-10-05" o "05/10/2026" (día primero).
export function parsearFecha(v: unknown): Date | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) throw new ErrorCelda("Fecha inválida", "VALOR_INVALIDO");
    return new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  }
  if (typeof v === "number") {
    // Serial de Excel (días desde 1899-12-30).
    if (v < 1 || v > 80000) throw new ErrorCelda("Fecha inválida", "VALOR_INVALIDO");
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
  }
  const t = String(v).trim();
  if (t === "") return null;
  let a: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (r) [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) [d, m, a] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else throw new ErrorCelda(`"${t}" no es una fecha (usá dd/mm/aaaa)`, "VALOR_INVALIDO");
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) throw new ErrorCelda(`"${t}" no es una fecha válida`, "VALOR_INVALIDO");
  return f;
}

// Identificadores: solo dígitos (se aceptan puntos y guiones de CUIL/DNI).
export function soloDigitos(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const t = typeof v === "number" ? String(Math.trunc(v)) : String(v).trim();
  if (t === "") return null;
  const d = t.replace(/[.\-\s]/g, "");
  if (!/^\d+$/.test(d)) throw new ErrorCelda(`"${t}" no es un identificador válido`, "LEGAJO_INVALIDO");
  return d;
}
