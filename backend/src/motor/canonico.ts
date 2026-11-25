import { createHash } from "node:crypto";

/**
 * JSON canónico: claves de objeto ordenadas recursivamente, sin espacios.
 * Los arrays conservan su orden. Los decimales (cualquier objeto con
 * toFixed, como decimal.js) van como string; los undefined se descartan; no
 * se admiten number no enteros (el dinero va como string).
 */
export function jsonCanonico(valor: unknown): string {
  if (valor === null) return "null";
  switch (typeof valor) {
    case "string": return JSON.stringify(valor);
    case "boolean": return valor ? "true" : "false";
    case "bigint": return JSON.stringify(valor.toString());
    case "number":
      if (!Number.isInteger(valor)) throw new Error("jsonCanonico: los decimales deben ir como string, no como number");
      return String(valor);
    case "object": {
      if (!Array.isArray(valor) && typeof (valor as { toFixed?: unknown }).toFixed === "function") {
        return JSON.stringify((valor as { toFixed(): string }).toFixed());
      }
      if (Array.isArray(valor)) return "[" + valor.map((x) => (x === undefined ? "null" : jsonCanonico(x))).join(",") + "]";
      const o = valor as Record<string, unknown>;
      const claves = Object.keys(o).filter((k) => o[k] !== undefined).sort();
      return "{" + claves.map((k) => JSON.stringify(k) + ":" + jsonCanonico(o[k])).join(",") + "}";
    }
    default:
      throw new Error(`jsonCanonico: tipo no soportado (${typeof valor})`);
  }
}

export function sha256Hex(texto: string): string {
  return createHash("sha256").update(texto, "utf8").digest("hex");
}
