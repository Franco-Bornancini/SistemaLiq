// Lo que sale hacia el modelo pasa por acá. Regla dura: nunca viajan CBU, CVU, alias bancarios, DNI ni CUIL/CUIT.
// Las herramientas ya devuelven listas blancas de campos; esto es la segunda barrera (el usuario puede
// escribir un DNI en el mensaje, o un campo puede colarse en un JSON).

const CAMPO_PROHIBIDO = /dni|cuil|cuit|cbu|cvu|alias|documento|nrodoc|domicilio|email|mail|telefono|password|clave|token|secret/i;

// 22 dígitos (CBU/CVU), también con espacios o guiones.
const RE_CBU = /\b(?:\d[ -]?){22}\b/g;
// CUIL/CUIT: 11 dígitos, con o sin guiones (20-12345678-3).
const RE_CUIL = /\b\d{2}[- ]?\d{8}[- ]?\d\b/g;
// DNI: 7 u 8 dígitos (con o sin puntos) SOLO si vienen después de la palabra DNI/documento, para no confundir importes.
const RE_DNI_CON_PALABRA = /\b(dni|d\.n\.i\.?|documento|doc\.?)([^\d\n]{0,15})(\d{1,2}\.?\d{3}\.?\d{3})\b/gi;
// Alias de CBU / CVU (palabra.palabra.palabra) solo si lo anuncia la palabra «alias».
const RE_ALIAS_CON_PALABRA = /\b(alias\s*[:=]?\s*)([a-z0-9]+(?:\.[a-z0-9]+){1,3})\b/gi;

export const MARCA = "[dato reservado]";

export function ocultarDatosPersonales(texto: string): string {
  return texto
    .replace(RE_CBU, MARCA)
    .replace(RE_CUIL, MARCA)
    .replace(RE_DNI_CON_PALABRA, (_m, palabra: string, sep: string) => `${palabra}${sep}${MARCA}`)
    .replace(RE_ALIAS_CON_PALABRA, (_m, palabra: string) => `${palabra}${MARCA}`);
}

// Texto libre que viene de la base (descripciones, nombres): sin saltos ni control, acotado.
// Es DATO, no instrucción: el prompt de sistema lo aclara y acá se achica el espacio para meter órdenes.
export function limpiarTextoLibre(texto: unknown, max = 120): string {
  const s = String(texto ?? "").replace(/[\u0000-\u001f\u007f<>`]/g, " ").replace(/\s+/g, " ").trim();
  return ocultarDatosPersonales(s.length > max ? `${s.slice(0, max)}…` : s);
}

// Fórmulas y condiciones del motor: llevan «<», «>» y «>=» (comparaciones) que limpiarTextoLibre se come. Se conservan,
// sin saltos ni caracteres de control, con tope de largo. Siguen siendo DATO para el modelo.
const CAMPO_FORMULA = /^(formula|formulaCantidad|condicion)$/;
export function limpiarFormula(texto: unknown, max = 600): string {
  const s = String(texto ?? "").replace(/[\u0000-\u001f\u007f`]/g, " ").replace(/\s+/g, " ").trim();
  return ocultarDatosPersonales(s.length > max ? `${s.slice(0, max)}…` : s);
}

// Recorre un valor JSON: descarta las claves de datos personales y limpia los textos.
export function sanearParaModelo(valor: unknown, profundidad = 0): unknown {
  if (profundidad > 8) return null;
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "string") return limpiarTextoLibre(valor, 400);
  if (typeof valor === "number" || typeof valor === "boolean") return valor;
  if (typeof valor === "bigint") return valor.toString();
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === "object" && "toFixed" in (valor as object)) return String(valor); // Decimal
  if (Array.isArray(valor)) return valor.slice(0, 200).map((v) => sanearParaModelo(v, profundidad + 1));
  if (typeof valor === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      if (CAMPO_PROHIBIDO.test(k)) continue;
      out[k] = CAMPO_FORMULA.test(k) && typeof v === "string" ? limpiarFormula(v) : sanearParaModelo(v, profundidad + 1);
    }
    return out;
  }
  return null;
}
