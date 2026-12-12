import { formatearDecimal, formatearImporte, normalizarDecimal } from "@/lib/format";

// Valores de reglas (escalas, parámetros, parámetros de concepto): viajan como
// string con hasta 6 decimales. Los porcentajes son fracción (0.11 = 11 %), pero
// en pantalla se escriben y se leen como porcentaje.

export type TipoValor = "IMPORTE" | "PORCENTAJE" | "CANTIDAD" | "BOOLEANO" | "TEXTO";

export const TIPOS_VALOR: Record<TipoValor, string> = {
  IMPORTE: "Importe",
  PORCENTAJE: "Porcentaje",
  CANTIDAD: "Cantidad",
  BOOLEANO: "Sí / no",
  TEXTO: "Texto",
};

/** Corre la coma decimal `lugares` posiciones (positivo = a la derecha) sin pasar por float. */
export function desplazarDecimal(valor: string, lugares: number): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(valor.trim());
  if (!m) return valor;
  const [, signo, entero, dec = ""] = m;
  const digitos = entero + dec;
  const pos = entero.length + lugares;
  let e: string;
  let d: string;
  if (pos <= 0) {
    e = "0";
    d = "0".repeat(-pos) + digitos;
  } else if (pos >= digitos.length) {
    e = digitos + "0".repeat(pos - digitos.length);
    d = "";
  } else {
    e = digitos.slice(0, pos);
    d = digitos.slice(pos);
  }
  e = e.replace(/^0+(?=\d)/, "");
  d = d.replace(/0+$/, "");
  return `${signo && /[1-9]/.test(e + d) ? "-" : ""}${e}${d ? `.${d}` : ""}`;
}

/** Saca los ceros que sobran a la derecha (`"0.110000"` → `"0.11"`). */
export function recortarDecimal(valor: string): string {
  return /^-?\d+\.\d+$/.test(valor) ? valor.replace(/\.?0+$/, "") : valor;
}

interface ValorCrudo {
  tipoValor: TipoValor;
  valorNumerico?: string | null;
  valorTexto?: string | null;
}

/** Cómo se lee un valor en pantalla. */
export function valorLegible({ tipoValor, valorNumerico, valorTexto }: ValorCrudo): string {
  if (tipoValor === "TEXTO") return valorTexto || "—";
  if (valorNumerico == null) return "—";
  const v = recortarDecimal(valorNumerico);
  switch (tipoValor) {
    case "IMPORTE":
      return formatearImporte(v);
    case "PORCENTAJE":
      return `${formatearDecimal(recortarDecimal(desplazarDecimal(valorNumerico, 2)))} %`;
    case "BOOLEANO":
      return Number(valorNumerico) !== 0 ? "Sí" : "No";
    default:
      return formatearDecimal(v);
  }
}

const coma = (s: string) => s.replace(".", ",");

/** De la API al campo de texto del formulario. */
export function valorParaInput(tipoValor: TipoValor, valorNumerico: string | null | undefined, valorTexto?: string | null): string {
  if (tipoValor === "TEXTO") return valorTexto ?? "";
  if (valorNumerico == null) return "";
  if (tipoValor === "BOOLEANO") return Number(valorNumerico) !== 0 ? "1" : "0";
  if (tipoValor === "PORCENTAJE") return coma(recortarDecimal(desplazarDecimal(valorNumerico, 2)));
  const v = recortarDecimal(valorNumerico);
  if (tipoValor === "IMPORTE") {
    const [entero, dec = ""] = v.split(".");
    return `${entero},${dec.padEnd(2, "0")}`;
  }
  return coma(v);
}

/** Del campo de texto al string que espera la API. Lanza un Error con el motivo si no es un número. */
export function valorDesdeInput(tipoValor: TipoValor, texto: string): string {
  if (tipoValor === "BOOLEANO") return texto === "1" ? "1" : "0";
  const n = normalizarDecimal(texto);
  if (n === null) throw new Error("Falta cargar el valor");
  if (!/^-?\d+(\.\d+)?$/.test(n)) throw new Error(`"${texto}" no es un número válido: usá coma para los decimales (por ejemplo 1.234,50)`);
  if ((n.split(".")[1]?.length ?? 0) > 6) throw new Error("El valor admite hasta 6 decimales");
  return tipoValor === "PORCENTAJE" ? desplazarDecimal(n, -2) : n;
}

/** Importe del básico (2 decimales) al string de la API. */
export function importeDesdeInput(texto: string, etiqueta = "El importe"): string {
  const n = normalizarDecimal(texto);
  if (n === null) throw new Error(`${etiqueta} es obligatorio`);
  if (!/^\d+(\.\d{1,2})?$/.test(n)) throw new Error(`${etiqueta} tiene que ser un importe válido (por ejemplo 1.250.000,50)`);
  return n;
}
